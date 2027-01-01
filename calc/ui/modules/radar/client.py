"""API Helix e EventSub. Só a Twitch recebe pedidos. Não há player nem envio de chat."""
import asyncio
import json
import http.client
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from .mentions import instant
from .signals import GAME
from .timing import starts

HOME = Path(__file__).resolve().parents[4] / "data/hideout"
LIBS = HOME / "radar-libs"
if LIBS.is_dir():
    sys.path.append(str(LIBS))
try:
    from websockets.asyncio.client import connect
    from websockets.exceptions import WebSocketException
except ImportError:
    connect = None
    WebSocketException = OSError

AUTH = "https://id.twitch.tv/oauth2/"
API = "https://api.twitch.tv/helix/"
EVENTS = "wss://eventsub.wss.twitch.tv/ws"
SCOPE = "user:read:chat"
CHAT_EVENTS = ("channel.chat.message", "channel.chat.message_delete", "channel.chat.clear_user_messages",
               "channel.chat.clear")


class Problem(Exception):
    def __init__(self, code, status=0, wait=0):
        self.code, self.status, self.wait = code, status, wait
        super().__init__(code)


def request(url, headers, body, method):
    req = urllib.request.Request(url, body, headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            raw = response.read(1_000_000)
            return json.loads(raw) if raw else {}, len(raw)
    except urllib.error.HTTPError as err:
        with err:
            if err.code == 429:
                reset = err.headers.get("Ratelimit-Reset", "")
                after = err.headers.get("Retry-After", "")
                delay = max(60, int(reset) - int(time.time()) + 1 if reset.isdigit() else 0,
                            int(after) if after.isdigit() else 0)
                raise Problem("limit", 429, delay) from None
            if url == AUTH + "token" and err.code == 400:
                try:
                    reason = json.loads(err.read(4096)).get("message")
                    if reason in ("authorization_pending", "slow_down"):
                        raise Problem(reason, 400)
                except ValueError:
                    pass
            raise Problem("api", err.code) from None
    except (OSError, ValueError, http.client.HTTPException) as exc:
        raise Problem("network") from exc


class Twitch:
    def __init__(self, run):
        self.run = run
        self.client = run.client
        self.tokens = run.tokens
        self.lock = asyncio.Lock()
        self.blocked = 0
        self.live = {}
        self.by_id = {}
        self.last = 0
        self.titles = {}
        self.started = time.time()
        self.events = asyncio.Event()
        self.moments = asyncio.Queue(maxsize=80)
        self.next_archive = {}

    async def call(self, url, headers=None, form=None, obj=None, method=None):
        if self.blocked > time.time():
            raise Problem("limit", 429, self.blocked - time.time())
        headers = dict(headers or {})
        data = None
        if form is not None:
            data = urllib.parse.urlencode(dict(form, client_id=self.client)).encode()
        if obj is not None:
            data = json.dumps(obj).encode()
            headers["Content-Type"] = "application/json"
        try:
            result, size = await asyncio.to_thread(request, url, headers, data, method)
        except Problem as e:
            if e.status == 429:
                self.blocked = time.time() + e.wait
            raise
        self.run.count(size)
        return result

    async def authorize(self):
        try:
            d = await self.call(AUTH + "device", form={"scopes": SCOPE})
        except Problem as e:
            if e.status in (400, 401, 403):
                raise Problem("client") from e
            raise
        until = time.time() + d["expires_in"]
        self.run.update(status="code", code=d["user_code"], expires=int(until))
        interval = max(5, d["interval"])
        while time.time() + interval < until:
            await asyncio.sleep(interval)
            try:
                self.tokens = await self.call(AUTH + "token", form={
                    "scopes": SCOPE, "device_code": d["device_code"],
                    "grant_type": "urn:ietf:params:oauth:grant-type:device_code"})
                self.run.update(status="starting", code="")
                return
            except Problem as e:
                if e.code == "slow_down":
                    interval += 5
                elif e.code != "authorization_pending":
                    if e.status in (400, 401, 403):
                        raise Problem("authorize") from e
                    raise
        raise Problem("expired")

    async def authenticated(self, url, **params):
        for attempt in range(2):
            token = self.tokens["access_token"]
            try:
                return await self.call(url, {"Client-Id": self.client, "Authorization": "Bearer " + token}, **params)
            except Problem as e:
                if e.status != 401:
                    raise
                if attempt or not self.tokens.get("refresh_token"):
                    raise Problem("authorize") from e
            async with self.lock:
                if self.tokens["access_token"] == token:
                    try:
                        self.tokens = await self.call(AUTH + "token", form={
                            "grant_type": "refresh_token", "refresh_token": self.tokens["refresh_token"]})
                    except Problem as e:
                        if e.status in (400, 401, 403):
                            raise Problem("authorize") from e
                        raise
                    self.run.save(self.tokens)

    async def validate(self):
        info = await self.authenticated(AUTH + "validate")
        if (info["client_id"] != self.client or not info.get("user_id")
                or set(info.get("scopes") or []) != {SCOPE}):
            raise Problem("authorize")
        self.uid = info["user_id"]
        self.validated = time.monotonic()

    async def get(self, path, **query):
        return (await self.authenticated(API + path + "?" + urllib.parse.urlencode(query, doseq=True)))["data"]

    async def streams(self):
        rows = await self.get("streams", user_id=list(self.by_id))
        online = {r["user_id"]: r for r in rows if r["user_id"] in self.by_id}
        self.live = {i: row for i, row in online.items() if row["game_id"] == GAME}
        self.last = time.monotonic()
        self.run.stream_ids = {self.by_id[i]: row["id"] for i, row in self.live.items()}
        for i, row in self.live.items():
            title = row["title"]
            if self.titles.get(i) != title:
                self.run.signal(self.by_id[i], "title", title)
        self.titles = {i: row["title"] for i, row in self.live.items()}
        languages = {self.by_id[i]: row.get("language") for i, row in self.live.items()}
        self.run.update(status="live", error="", checked=int(time.time()), languages=languages, online={
            self.by_id[i]: "poe" if i in self.live else "other" for i in online})
        self.events.set()

    async def poll(self):
        while True:
            await asyncio.sleep(30)
            if time.monotonic() - self.validated >= 3500:
                await self.validate()
            await self.streams()

    async def clips(self):
        # A primeira consulta inclui títulos recentes para a busca, sem notificar fatos antigos.
        seen = set()
        while True:
            for i in list(self.live):
                if i not in self.live:
                    continue
                since = max(self.started, time.time() - 240) if i in seen else time.time() - 86400
                start = datetime.fromtimestamp(since, timezone.utc)
                try:
                    rows = await self.get("clips", broadcaster_id=i, first=30, started_at=start.isoformat())
                    self.run.update(clip_error="")
                except Problem as e:
                    if e.code in ("authorize", "limit"):
                        raise
                    self.run.update(clip_error=e.code)
                    break
                seen.add(i)
                past = []
                for row in rows:
                    if (row["game_id"] == GAME and row["broadcaster_id"] == i
                            and re.fullmatch(r"[\w-]{1,150}", row["id"])):
                        clip = "https://clips.twitch.tv/" + row["id"]
                        at = instant(row.get("created_at"))
                        if at < self.started:
                            past.append(dict(channel=self.by_id[i], source="clip", text=row["title"], at=at, clip=clip))
                        else:
                            self.run.signal(self.by_id[i], "clip", row["title"], clip=clip)
                if past:
                    with self.run.owner.lock:
                        if self.run.owner.active is self.run:
                            self.run.owner.search.backfill(past)
                await asyncio.sleep(1)
            await asyncio.sleep(90)

    async def history(self):
        # A estimativa usa metadados, sem baixar vídeo. Reutiliza o cálculo após reconexões.
        while True:
            for uid, login in self.by_id.items():
                if time.monotonic() < self.run.history_due.get(uid, 0):
                    continue
                try:
                    rows = await self.get("videos", user_id=uid, type="archive", sort="time", first=24)
                except Problem as e:
                    if e.code in ("authorize", "limit"):
                        raise
                    break
                self.run.hours[login] = starts(rows)
                self.run.history_due[uid] = time.monotonic() + 86400
                self.run.update(hours=self.run.hours.copy())
                await asyncio.sleep(1)
            await asyncio.sleep(900)

    async def archives(self):
        # O alerta sai primeiro. Procura apenas o VOD da transmissão que originou o aviso.
        cache = {}
        while True:
            i, stream, alert = await self.moments.get()
            sid = stream["id"]
            previous, until, vod = cache.get(i, (None, 0, None))
            if sid != previous or time.monotonic() >= until:
                try:
                    rows = await self.get("videos", user_id=i, type="archive", first=3)
                except Problem as e:
                    if e.code in ("authorize", "limit"):
                        raise
                    rows = []
                vod = next((r for r in rows if r.get("stream_id") == sid and r["id"].isdigit()), None)
                cache[i] = (sid, time.monotonic() + (600 if vod else 90), vod)
            if vod:
                try:
                    start = datetime.fromisoformat(vod["created_at"].replace("Z", "+00:00")).timestamp()
                except (ValueError, KeyError):
                    continue
                with self.run.owner.lock:
                    if self.run.owner.active is self.run:
                        self.run.owner.search.archive(self.by_id[i], sid, vod["id"], int(start))
                offset = max(0, int(alert["at"] - start) - 60)
                h, rest = divmod(offset, 3600)
                m, s = divmod(rest, 60)
                self.run.add_vod(alert, f"https://www.twitch.tv/videos/{vod['id']}?t={h}h{m}m{s}s")

    def message(self, event, kind="channel.chat.message"):
        i = event["broadcaster_user_id"]
        if (i not in self.live or time.monotonic() - self.last > 90
                or event.get("source_broadcaster_user_id") not in (None, "", i)):
            return
        if kind != CHAT_EVENTS[0]:
            # Um apagamento nunca pode ser confundido com uma mensagem.
            if kind in CHAT_EVENTS[1:]:
                with self.run.owner.lock:
                    if self.run.owner.active is self.run:
                        self.run.owner.search.remove_chat(self.by_id[i], event.get("target_user_id", ""),
                                                          event.get("message_id", ""))
            return
        author = event["chatter_user_id"]
        trusted = author == i or any(b["set_id"] == "moderator" for b in event.get("badges", []))
        alert = self.run.signal(self.by_id[i], "chat", event["message"]["text"], author=author, trusted=trusted,
                                message_id=event.get("message_id", ""))
        self.replay(i, alert)

    def caption(self, channel, text, source="cc", stream=None):
        i = next((i for i in self.live if self.by_id.get(i) == channel), None)
        if i and time.monotonic() - self.last < 90 and (not stream or self.live[i]["id"] == stream):
            self.replay(i, self.run.signal(channel, source, text))

    def replay(self, i, alert):
        sid = self.live[i]["id"]
        now = time.monotonic()
        if not self.moments.full() and (alert or now >= self.next_archive.get(sid, 0)):
            # Reutilizar a gravação para todas as menções, inclusive as que não geraram alerta.
            self.next_archive[sid] = now + 600
            self.moments.put_nowait((i, self.live[i], alert or {"at": int(time.time())}))

    async def receive(self, ws, timeout):
        packet = await asyncio.wait_for(ws.recv(decode=False), timeout)
        self.run.count(len(packet))
        return json.loads(packet)

    async def welcome(self, url):
        ws = await connect(url, ping_interval=None, open_timeout=10, close_timeout=2, max_queue=64)
        try:
            msg = await self.receive(ws, 10)
            if msg["metadata"]["message_type"] != "session_welcome":
                raise Problem("socket")
            return ws, msg["payload"]["session"]
        except BaseException:
            await ws.close()
            raise

    async def session(self):
        ws, session = await self.welcome(EVENTS)
        subscriptions = {}
        refused = set()
        try:
            # Uma conexão para todos. Só entra em chats que estão transmitindo PoE 2.
            while self.live:
                for i in subscriptions.keys() - self.live.keys():
                    for key in subscriptions.pop(i):
                        url = API + "eventsub/subscriptions?" + urllib.parse.urlencode({"id": key})
                        await self.authenticated(url, method="DELETE")
                for i in self.live.keys() - subscriptions.keys() - refused:
                    ids = []
                    for event_type in CHAT_EVENTS:
                        sub = {"type": event_type, "version": "1",
                               "condition": {"broadcaster_user_id": i, "user_id": self.uid},
                               "transport": {"method": "websocket", "session_id": session["id"]}}
                        try:
                            reply = await self.authenticated(API + "eventsub/subscriptions", obj=sub)
                            ids.append(reply["data"][0]["id"])
                        except Problem as e:
                            if e.status != 403:
                                raise
                            refused.add(i)
                            break
                    if ids:
                        subscriptions[i] = ids
                self.run.update(chats=[self.by_id[i] for i in subscriptions], chat_error="denied" if refused else "")
                if not subscriptions:
                    await asyncio.sleep(90)
                    return
                msg = await self.receive(ws, (session.get("keepalive_timeout_seconds") or 10) + 5)
                kind = msg["metadata"]["message_type"]
                payload = msg["payload"]
                if kind == "notification":
                    self.message(payload["event"], payload.get("subscription", {}).get("type", CHAT_EVENTS[0]))
                elif kind == "revocation":
                    i = payload["subscription"]["condition"]["broadcaster_user_id"]
                    subscriptions.pop(i, None)
                    refused.add(i)
                elif kind == "session_reconnect":
                    url = payload["session"]["reconnect_url"]
                    origin = urllib.parse.urlsplit(url)
                    if origin.scheme != "wss" or not (origin.hostname or "").endswith(".twitch.tv"):
                        raise Problem("socket")
                    old = ws
                    ws, session = await self.welcome(url)
                    await old.close()  # a Twitch transfere as inscrições para a conexão nova
        finally:
            self.run.update(chats=[])
            await ws.close()

    async def chat(self):
        while True:
            await self.events.wait()
            self.events.clear()
            if not self.live:
                continue
            try:
                await self.session()
            except (Problem, WebSocketException, OSError, ValueError) as e:
                if isinstance(e, Problem) and e.code in ("authorize", "limit"):
                    raise
                self.run.update(chat_error="socket")
                await asyncio.sleep(15)
            if self.live:
                self.events.set()

    async def monitor(self):
        if not self.tokens:
            await self.authorize()
        await self.validate()
        self.run.save(self.tokens)
        users = await self.get("users", login=self.run.channels)
        self.by_id = {r["id"]: r["login"].lower() for r in users if r["login"].lower() in self.run.channels}
        self.run.update(missing=sorted(set(self.run.channels) - set(self.by_id.values())))
        if not self.by_id:
            raise Problem("missing")
        await self.streams()
        self.run.caption = self.caption
        jobs = [asyncio.create_task(self.poll()), asyncio.create_task(self.clips()),
                asyncio.create_task(self.archives()), asyncio.create_task(self.history())]
        if self.run.chat:
            if connect:
                jobs.append(asyncio.create_task(self.chat()))
            else:
                self.run.update(chat_error="dependency")
        try:
            await asyncio.gather(*jobs)
        finally:
            self.run.caption = None
            for task in jobs:
                task.cancel()
            await asyncio.gather(*jobs, return_exceptions=True)
