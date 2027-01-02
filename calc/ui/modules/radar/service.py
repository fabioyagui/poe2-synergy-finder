"""Um monitor por servidor do Hideout. Continua com o navegador fechado."""
import asyncio
import json
import os
import re
import threading
import time
from collections import deque

from . import desktop, mobile, player, speech
from .client import HOME, Problem, Twitch, connect
from .mentions import Mentions
from .signals import DAY, DEFAULTS, Detector, channels


def write(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_bytes(raw)
    os.replace(temp, path)


class Run:
    """Uma geração. Respostas atrasadas nunca religam uma sessão pausada."""
    def __init__(self, radar, tokens):
        self.owner = radar
        self.tokens = tokens
        self.client = radar.config["client"]
        self.channels = radar.config["channels"]
        self.chat = radar.config["chat"]
        self.loop = self.task = self.caption = None
        self.history_due, self.hours = {}, {}
        self.stream_ids = {}
        self.voices = speech.Streams()
        self.pending = []
        self.notifier = None
        self.outbox = deque(maxlen=80)
        self.sender = None

    def update(self, **fields):
        with self.owner.lock:
            if self.owner.active is self:
                self.owner.state.update(fields)

    def count(self, size):
        with self.owner.lock:
            if self.owner.active is self:
                self.owner.state["bytes"] += size

    def save(self, tokens):
        with self.owner.lock:
            if self.owner.active is not self:
                return
            if tokens != self.owner.tokens:
                if os.name == "nt":
                    raw = json.dumps({"client": self.client, "tokens": tokens}).encode()
                    write(self.owner.vault, desktop.protect(raw))
                self.owner.tokens = tokens
                self.owner.store(True)
            self.tokens = tokens

    def signal(self, channel, source, text, *, message_id="", **meta):
        with self.owner.lock:
            if self.owner.active is not self:
                return
            if source == "chat":
                self.owner.state["messages"] += 1
            origin = "team" if source == "chat" and meta.get("trusted") else source
            hit = self.owner.search.remember(channel, origin, text, self.stream_ids.get(channel, ""),
                                             author=meta.get("author", ""), message=message_id,
                                             clip=meta.get("clip", ""))
            alert = self.owner.detector.feed(channel, source, text, **meta)
            if hit and alert:
                # Um único aviso no celular mesmo se a triagem geral e uma busca coincidirem.
                hit["topic"] += " · " + alert["topic"]
                alert["match"] = hit
            elif hit:
                alert = hit
            if not alert:
                return
            self.owner.alerts.appendleft(alert)
            push = hit if hit and self.owner.phone.accepts(hit) else alert
            if self.owner.phone.accepts(push):
                self.outbox.append((self.owner.phone.topic, push))
                if self.sender is None or self.sender.done():
                    self.sender = asyncio.create_task(self.push())
            if self.owner.config["notify"]:
                self.pending.append(alert)
                if self.notifier is None or self.notifier.done():
                    self.notifier = asyncio.create_task(self.notify())
            return alert

    def add_vod(self, alert, url):
        with self.owner.lock:
            if self.owner.active is self:
                alert["vod"] = url
                if "match" in alert:
                    alert["match"]["vod"] = url

    async def push(self):
        # Um envio por indício selecionado, separado do agrupamento de avisos do Windows.
        while self.outbox:
            await asyncio.sleep(1)
            topic, alert = self.outbox.popleft()
            for attempt in range(2):
                result = await asyncio.to_thread(self.owner.phone.send, self.owner, topic, self, alert)
                if result == "limit":
                    self.outbox.clear()
                    return
                if result != "network" or attempt:
                    break
                await asyncio.sleep(8)

    async def notify(self):
        # Agrupa rajadas sem criar um processo para cada evento.
        while self.pending:
            await asyncio.sleep(1)
            group, self.pending = self.pending, []
            a = max(group, key=lambda alert: (alert.get("jewel", False), alert["kind"] == "market",
                                              alert["source"] not in ("tip", "chat")))
            if a["kind"] == "market":
                label = "Compra relatada" if a["intent"] == "bought" else "Procura"
                origin = {"voice": "Voz · IA", "cc": "CC", "chat": "Chat", "team": "Canal ou mod", "title": "Título",
                          "clip": "Clipe", "tip": "Pista do chat"}[a["source"]]
                body = origin + " · " + a["topic"]
            elif a["kind"] == "search":
                label, body = "Busca ativa", a["topic"]
            else:
                label = "Possível build" if a["kind"] == "build" else "Possível estratégia"
                body = a["detail"] or a["topic"]
            title = f"Hideout · {label} · {a['channel']}"
            if len(group) > 1:
                body = f"+{len(group)-1} no Radar · " + body
            ok = await asyncio.to_thread(desktop.toast, title, body)
            self.update(notice="sent" if ok else "failed")
            await asyncio.sleep(10)

    async def work(self):
        self.loop, self.task = asyncio.get_running_loop(), asyncio.current_task()
        delay = 15
        while self.owner.active is self:
            try:
                await Twitch(self).monitor()
                return
            except Problem as e:
                if e.code in ("client", "expired", "authorize", "missing") or not self.tokens:
                    self.update(status=e.code, code="")
                    return
                pause = max(delay, e.wait)
                self.update(status="retry", error=e.code, chats=[], online={}, retry=int(time.time()+pause))
                await asyncio.sleep(pause)
                delay = min(delay * 2, 300)

    def start(self):
        try:
            asyncio.run(self.work())
        except asyncio.CancelledError:
            pass
        except Exception as e:
            # Não imprimir mensagens de bibliotecas que possam conter dados do OAuth.
            self.update(status="failure", code="", error=type(e).__name__)
        finally:
            with self.owner.lock:
                if self.owner.active is self:
                    self.owner.active = None

    def stop(self):
        if self.task and self.loop and not self.loop.is_closed():
            try:
                self.loop.call_soon_threadsafe(self.task.cancel)
            except RuntimeError:
                pass


class Radar:
    def __init__(self, directory):
        self.lock = threading.RLock()
        self.phone = mobile.Phone(directory)
        self.search = Mentions(directory)
        self.path = directory / "radar.json"
        self.vault = directory / "radar.dpapi"
        self.config = dict(client="", channels=DEFAULTS, chat=True, notify=True, enabled=False)
        self.active = self.tokens = self.detector = None
        self.alerts = deque(maxlen=80)
        self.state = dict(status="idle")
        self.test_at = self.caption_at = -100
        try:
            if self.path.is_file():
                self.config = self.settings(json.loads(self.path.read_bytes()))
            if os.name == "nt" and self.vault.is_file():
                saved = json.loads(desktop.protect(self.vault.read_bytes(), decrypt=True))
                if self.config["client"] == saved["client"]:
                    self.tokens = saved["tokens"]
        except (KeyError, TypeError, ValueError, OSError):
            self.state["status"] = "authorize"

    @staticmethod
    def settings(b):
        if not isinstance(b, dict) or not isinstance(b.get("client"), str) or not re.fullmatch("[a-zA-Z0-9]{10,64}", b["client"]):
            raise ValueError("client")
        return dict(client=str(b["client"]), channels=channels(b.get("channels")),
                    chat=b.get("chat") is True, notify=b.get("notify") is True, enabled=b.get("enabled") is True)

    def store(self, enabled):
        self.config["enabled"] = enabled
        write(self.path, json.dumps(self.config).encode())

    def apply_pending_channels(self):
        # A versão anterior ainda pode regravar radar.json ao renovar o acesso.
        # Só acrescentar à lista original, sem desfazer edições feitas nesse intervalo.
        path = self.path.with_name("radar-next.json")
        if not path.is_file():
            return
        try:
            pending = json.loads(path.read_bytes())
            if self.config["client"] and isinstance(pending, dict) and pending.get("before") == self.config["channels"]:
                names = channels(self.config["channels"] + channels(pending.get("add")))
                updated = dict(self.config, channels=names)
                write(self.path, json.dumps(updated).encode())
                self.config = updated
            path.unlink(missing_ok=True)
        except (OSError, ValueError):
            # Uma atualização inválida não deve parar os canais já configurados.
            return

    def view(self):
        with self.lock:
            while self.alerts and self.alerts[-1]["at"] < time.time() - DAY:
                self.alerts.pop()
            self.search.prune(int(time.time()))
            return {**self.state, "watches": list(self.search.rules.values()), "searchError": self.search.error,
                    "indexed": len(self.search.rows), "searchSince": self.search.since, "voices": self.active.voices.active() if self.active else [],
                    "voiceLimit": speech.LIMIT, "phone": self.phone.view(), "config": self.config.copy(), "defaults": DEFAULTS, "running": bool(self.active),
                    "connected": bool(self.tokens), "alerts": [a.copy() for a in self.alerts], "websocket": bool(connect)}

    def stop(self):
        with self.lock:
            old, self.active = self.active, None
            if old:
                old.stop()
            self.state = dict(status="idle")

    def start(self, auto=False):
        with self.lock:
            if auto:
                self.apply_pending_channels()
                self.search.resume(self.config["channels"])
            if auto and not (self.config["enabled"] and self.tokens):
                return
            self.stop()
            self.detector = self.detector or Detector()
            self.state = dict(status="starting", messages=0, bytes=0, since=int(time.time()))
            self.active = Run(self, self.tokens)
            threading.Thread(target=self.active.start, name="HideoutRadar", daemon=True).start()

    def manage(self, b):
        if not isinstance(b, dict):
            raise ValueError("op")
        op = b.get("op")
        with self.lock:
            if op == "search":
                return self.search.find(b, self.config["channels"])
            if op in ("watch", "watch-toggle", "unwatch"):
                self.search.update(op, b, self.config["channels"], write)
                return self.view()
            if op == "search-clear":
                self.search.clear()
                return self.view()
            if op == "player":
                return {"port": player.open_player()}
            if op == "voice-stop":
                if self.active and isinstance(b.get("channel"), str):
                    self.active.voices.stop(b["channel"], b.get("session"))
                return {"ok": True}
            if op == "cc":
                run, text, name = self.active, b.get("text"), b.get("channel")
                # O navegador só envia uma pequena janela de texto do canal aberto.
                if (not run or not run.caption or name not in run.channels or self.state.get("status") != "live"
                        or not isinstance(text, str) or not 1 <= len(text) <= 550):
                    return {"ok": False}
                if time.monotonic() - self.caption_at >= .8:
                    self.caption_at = time.monotonic()
                    run.loop.call_soon_threadsafe(run.caption, name, text)
                return {"ok": True}
            if op == "phone-topic":
                if not self.phone.topic or b.get("rotate") is True:
                    self.phone.save(False, self.phone.exclude, write, create=True)
                return {**self.view(), "topic": self.phone.topic}
            if op == "phone-save":
                self.phone.save(b.get("enabled"), b.get("exclude"), write)
                return self.view()
            if op == "phone-test" and not self.phone.topic:
                raise ValueError("phone")
            if op in ("test", "phone-test"):
                phone, topic = self.phone, self.phone.topic
                if time.monotonic() - self.test_at < 10:
                    raise ValueError("wait")
                self.test_at = time.monotonic()
            elif op in ("start", "connect"):
                config = self.settings(b)
                if op == "start" and (not self.tokens or self.config["client"] != config["client"]):
                    raise ValueError("authorize")
                self.stop()
                if op == "connect":
                    self.vault.unlink(missing_ok=True)
                    self.tokens = None
                self.config = config
                self.store(bool(self.tokens))
                self.start()
            elif op in ("pause", "forget"):
                self.stop()
                if op == "forget":
                    self.path.with_name("radar-next.json").unlink(missing_ok=True)
                    self.search.path.unlink(missing_ok=True)
                    self.search = Mentions(self.path.parent)
                    self.phone.path.unlink(missing_ok=True)
                    self.phone = mobile.Phone(self.path.parent)
                    self.vault.unlink(missing_ok=True)
                    self.path.unlink(missing_ok=True)
                    self.config = dict(client="", channels=DEFAULTS, chat=True, notify=True, enabled=False)
                    self.tokens = self.detector = None
                    self.alerts.clear()
                elif self.config["client"]:
                    self.store(False)
            elif op == "clear":
                self.alerts.clear()
            elif op != "status":
                raise ValueError("op")
            if op not in ("test", "phone-test"):
                return self.view()
        if op == "phone-test":
            outcome = phone.send(self, topic)
            return {**self.view(), "phoneTest": outcome}
        success = desktop.toast("Hideout · Radar de PoE 2", "Aviso de teste. Nenhuma descoberta real.")
        return {**self.view(), "test": success}


radar = Radar(HOME)


def handle(handler):
    size = handler.headers.get("Content-Length", "")
    audio = handler.headers.get("Content-Type") == "application/octet-stream"
    if (not handler.own_page() or handler.headers.get("X-Hideout") != "radar"
            or handler.headers.get("Origin") not in (None, "http://" + handler.headers.get("Host", ""))
            or not size.isdigit() or int(size) > (speech.MAX_BYTES if audio else 4096)):
        return handler.send_error(403)
    try:
        if audio:
            return handler.answer(speech.transcribe(radar, handler.headers.get("X-Radar-Channel", ""),
                handler.headers.get("X-Radar-Session", ""), handler.rfile.read(int(size))))
        data = json.loads(handler.rfile.read(int(size)))
        result = radar.manage(data)
    except ValueError as e:
        result = {"problem": str(e) if str(e) in ("client", "channels", "authorize", "wait", "search", "watch-limit") else "invalid"}
    except OSError:
        result = {"problem": "storage"}
    return handler.answer(result)
