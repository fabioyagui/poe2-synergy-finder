"""Provas sem rede e sem modificar a sessão do Windows ou o servidor do jogador."""
import asyncio
import io
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

from modules.radar.client import API, AUTH, Problem, SCOPE, Twitch
from modules.radar.service import Radar, Run, handle
from modules.radar.signals import DAY, DEFAULTS, GAME, Detector, channels


def local():
    with patch.object(Path, "is_file", return_value=False):
        r = Radar(Path("no-data"))
    r.config.update(client="examplepublicid", notify=False)
    r.detector = Detector()
    r.active = run = Run(r, {"access_token": "test-access", "refresh_token": "test-refresh"})
    run.update(bytes=0, messages=0)
    return r, run


class Signals(unittest.TestCase):
    def setUp(self):
        self.d = Detector()

    def test_channels(self):
        self.assertEqual(len(set(channels(DEFAULTS))), 18)
        self.assertEqual(DEFAULTS[-3:], ["carn_", "malakatv", "deadrabb1t"])
        self.assertEqual(channels(DEFAULTS[:-1] + ["https://www.twitch.tv/DEADRABB1T"]), DEFAULTS)
        self.assertIn("xthefarmerx", DEFAULTS)
        self.assertIn("empyriangaming", DEFAULTS)
        self.assertTrue({"ds_lily", "guythatdies"} <= set(DEFAULTS))
        self.assertEqual(channels(["https://www.twitch.tv/Fubgun/", "@Zizaran"]), ["fubgun", "zizaran"])
        for bad in ([], DEFAULTS + ["extra"], ["a", "@A"], ["x?url"], [None], ["foo.test/a"]):
            with self.assertRaises(ValueError):
                channels(bad)

    def test_add_channels_on_next_start_preserves_local_settings(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            old = dict(client="examplepublicid", channels=DEFAULTS[:-1], enabled=False, chat=False, notify=True)
            (root / "radar.json").write_text(json.dumps(old))
            pending = root / "radar-next.json"
            pending.write_text(json.dumps(dict(before=old["channels"], add=["DEADRABB1T"])))
            radar = Radar(root)
            self.assertEqual(radar.config, old)
            radar.start(auto=True)
            self.assertIsNone(radar.active)
            self.assertEqual(Radar(root).config, dict(old, channels=DEFAULTS))
            self.assertFalse(pending.exists())

    def test_pending_channels_respect_edits_and_validation(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            saved = dict(client="examplepublicid", channels=["custom"], enabled=False, chat=True, notify=False)
            (root / "radar.json").write_text(json.dumps(saved))
            for before, add in [(["other"], ["deadrabb1t"]), (["custom"], ["@Custom"]),
                                (["custom"], DEFAULTS), (["custom"], ["bad/name"])]:
                (root / "radar-next.json").write_text(json.dumps(dict(before=before, add=add)))
                radar = Radar(root)
                radar.start(auto=True)
                self.assertEqual(radar.config, saved)
                self.assertEqual(Radar(root).config, saved)

    def test_two_viewers_same_channel_no_chat_log(self):
        def tip(name, at, channel="demo"):
            return self.d.feed(channel, "chat", "new Contagion build secret-example", author=name, now=at)
        self.assertIsNone(tip("alex", 0))
        self.assertIsNone(tip("alex", 1))
        self.assertIsNone(tip("bob", 2, "elsewhere"))
        self.assertIsNone(tip("bob", 130))
        alert = tip("alex", 136)
        self.assertEqual(alert["source"], "chat")
        self.assertIn("Contagion", alert["topic"])
        self.assertNotIn("secret-example", str(alert))
        self.assertNotIn("alex", str(alert))
        self.assertIsNone(self.d.feed("elsewhere", "title", "New Contagion build", now=138))
        self.assertTrue(self.d.feed("elsewhere", "title", "New Contagion build", now=138+DAY))

    def test_multilingual_farm(self):
        self.assertIsNone(self.d.feed("x", "chat", "nova estratégia de Breach", author="1"))
        a = self.d.feed("x", "chat", "Breach farm, 25 div/h", author="2")
        self.assertEqual(a["kind"], "strategy")
        self.assertIn("25 div/h", a["topic"])
        self.assertTrue(self.d.feed("x", "clip", "Novo método de craft com omens"))

    def test_noise_and_links(self):
        for s in ("!pob", "new player", "not a new build", "new build?", "drop enabled", "http://bad.test/pobb.in/abcd"):
            self.assertIsNone(self.d.feed("x", "chat", s, trusted=True))
        old = "https://pobb.in/abcd"
        self.assertIsNone(self.d.feed("x", "chat", old, trusted=True))
        self.assertIsNone(self.d.feed("x", "chat", old, trusted=True))
        new = "https://pobb.in/XYZ123"
        a = self.d.feed("x", "chat", new + "?utm_source=test", trusted=True)
        self.assertEqual(a["url"], new)
        self.assertIsNone(self.d.feed("x", "chat", new, trusted=True))
        self.assertEqual(self.d.feed("x", "title", "new Spark build https://pobb.in.evil/foo")["url"], "")

    def test_local_controls(self):
        r, run = local()
        r.tokens = run.tokens
        r.config["client"] = ""
        self.assertNotIn("test-access", json.dumps(r.view()))
        r.manage({"op": "pause"})
        run.update(status="live")
        run.signal("demo", "title", "new build")
        self.assertEqual(r.view()["status"], "idle")
        self.assertFalse(r.view()["alerts"])

    def test_jewel_tip_then_team(self):
        text = "WTB sapphire 12% increased critical damage bonus and 5% cast speed for Spark 3.5 div private-text"
        alert = self.d.feed("demo", "chat", text, author="alice")
        self.assertEqual((alert["kind"], alert["source"], alert["intent"]), ("market", "tip", "seeking"))
        self.assertTrue(alert["jewel"])
        self.assertEqual(alert["item"], "sapphire")
        self.assertEqual(alert["mods"], ["12% increased critical damage bonus", "5% cast speed"])
        self.assertEqual(alert["price"], "3.5 div")
        self.assertIn("Spark", alert["context"])
        self.assertNotIn("private-text", str(alert))
        self.assertIsNone(self.d.feed("demo", "chat", text, author="bob"))
        self.assertEqual(self.d.feed("demo", "chat", text, trusted=True)["source"], "team")
        self.assertTrue(self.d.feed("demo", "cc", text.replace("5%", "7%")))
        self.assertTrue(self.d.feed("other", "cc", text))

    def test_wanted_bought_farm_and_gear(self):
        a = self.d.feed("x", "cc", "Procuro joia com 8% de dano crítico e velocidade de ataque por 2 div")
        self.assertEqual(a["mods"], ["8% de dano critico", "velocidade de ataque"])
        b = self.d.feed("x", "cc", "Comprei joia com 8% de dano crítico e velocidade de ataque por 2 div")
        self.assertEqual((b["intent"], b["price"]), ("bought", "2 div"))
        c = self.d.feed("x", "title", "Buying breach tablets with pack size for new farm 20 div/h")
        self.assertIn("breach", c["context"])
        self.assertFalse(c["price"])
        self.assertIn("pack size", c["mods"])
        d = self.d.feed("x", "chat", "need +5 to all spell skills wand with cast speed", author="a")
        self.assertIn("+5 to all spell skills", d["mods"])
        self.assertTrue(self.d.feed("x", "cc", "buying The Adorned 10 div")["jewel"])
        self.assertEqual(self.d.feed("x", "cc", "WTB time-lost emerald with crit multi")["item"], "time-lost emerald")

    def test_vague_tip_and_noise(self):
        for text in ("WTS ruby crit chance", "selling sapphire cast speed", "I didn't buy this jewel",
                     "Não quero comprar joia com dano crítico", "did he buy a wand?", "!buy jewel",
                     "looking for a group", "I need help", "https://example.com/buy/jewel/cast-speed"):
            self.assertIsNone(self.d.feed("x", "chat", text, trusted=True), text)
        self.assertIsNone(self.d.feed("x", "chat", "WTB jewel 4 div", author="alice"))
        self.assertEqual(self.d.feed("x", "chat", "WTB jewel 4 div", author="bob")["source"], "chat")

    def test_start_times_midnight_restarts_and_irregular(self):
        from datetime import datetime, timezone
        from modules.radar.timing import starts
        now = datetime(2026, 4, 20, tzinfo=timezone.utc).timestamp()
        def sample(times):
            return [{"created_at": f"2026-04-{i:02}T{t}:00Z", "duration": "1h"} for i, t in enumerate(times, 1)]
        rows = sample(["23:55", "23:59", "04:00", "00:08", "00:10"])
        rows += [{"created_at": "2026-04-01T22:00:00Z", "duration": "8m"},
                 {"created_at": "2026-04-02T01:05:00Z", "duration": "1h20m"},
                 {"created_at": "2025-04-01T22:00:00Z", "duration": "8h"}, {}]
        self.assertEqual(starts(rows, now), dict(start=1425, end=15, hits=4, count=5))
        self.assertEqual(starts(rows[:3], now), dict(count=3))
        self.assertEqual(starts(sample(["00:00", "04:00", "08:00", "13:00", "19:00"]), now), dict(count=5))

    def test_http_gate(self):
        h = Mock()
        h.own_page.return_value = True
        h.headers = {"Host": "localhost:8790", "Content-Length": "2", "X-Hideout": "radar",
                     "Origin": "https://not-local.invalid"}
        h.rfile = io.BytesIO(b"{}")
        handle(h)
        h.send_error.assert_called_once_with(403)
        h.headers.pop("Origin")
        h.headers.pop("X-Hideout")
        handle(h)
        self.assertEqual(h.send_error.call_count, 2)
        self.assertEqual(h.rfile.tell(), 0)


class Events(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.r, self.run = local()
        self.t = Twitch(self.run)
        self.t.by_id = {str(i): name for i, name in enumerate(DEFAULTS)}
        self.t.uid = "reader"

    async def test_language_by_live(self):
        self.t.get = AsyncMock(return_value=[
            {"user_id": "15", "game_id": GAME, "title": "stream", "id": "a", "language": "en"},
            {"user_id": "16", "game_id": GAME, "title": "stream", "id": "b", "language": "pt"}])
        await self.t.streams()
        self.assertEqual(self.r.state["languages"], {"carn_": "en", "malakatv": "pt"})

    async def test_stream_filter_and_switch(self):
        self.t.get = AsyncMock(side_effect=[
            [{"user_id": "0", "game_id": GAME, "title": "Testing new Spark build", "id": "a"},
             {"user_id": "1", "game_id": "other", "title": "Testing new Arc build"}], []])
        await self.t.streams()
        self.assertEqual(set(self.t.live), {"0"})
        self.assertEqual(len(self.r.alerts), 1)
        await self.t.streams()
        self.t.message({"broadcaster_user_id": "0"})
        self.assertFalse(self.t.live)
        self.assertEqual(self.r.state["messages"], 0)

    async def test_all_chats_handoff_and_close(self):
        self.t.live = {i: {"id": "stream-" + i} for i in self.t.by_id}
        self.t.last = time.monotonic()
        self.t.authenticated = AsyncMock(return_value={"data": [{"id": "event-id"}]})
        a, b = AsyncMock(), AsyncMock()
        self.t.welcome = AsyncMock(side_effect=[(a, {"id": "ws1"}), (b, {"id": "ws2"})])
        e = {"broadcaster_user_id": "0", "chatter_user_id": "0", "message": {"text": "Testing new Spark build"}}
        def pkt(kind, **payload):
            return {"metadata": {"message_type": kind}, "payload": payload}
        self.t.receive = AsyncMock(side_effect=[
            pkt("session_keepalive"), pkt("notification", event=dict(e, source_broadcaster_user_id="5")),
            pkt("session_reconnect", session={"reconnect_url": "wss://abc.twitch.tv/ws?reconnect=1"}),
            pkt("notification", event=e), pkt("notification", event=e), TimeoutError()])
        with self.assertRaises(TimeoutError):
            await self.t.session()
        self.assertEqual(len(self.r.alerts), 1)
        self.assertEqual(self.r.state["messages"], 2)
        self.assertEqual(self.t.authenticated.await_count, len(DEFAULTS) * 4)
        self.assertEqual(self.t.moments.qsize(), 1)
        a.close.assert_awaited_once()
        b.close.assert_awaited_once()
        for call in self.t.authenticated.await_args_list:
            self.assertEqual(call.args[0], API + "eventsub/subscriptions")
        self.assertEqual({call.kwargs["obj"]["type"] for call in self.t.authenticated.await_args_list},
                         {"channel.chat.message", "channel.chat.message_delete",
                          "channel.chat.clear_user_messages", "channel.chat.clear"})

    async def test_cc_live_and_no_transcript(self):
        self.t.live = {"0": {"id": "stream-a"}}
        self.t.last = time.monotonic()
        self.t.caption(DEFAULTS[1], "testing new Spark build")
        self.assertFalse(self.r.alerts)
        self.t.caption(DEFAULTS[0], "testing new Spark build private-example")
        self.assertEqual(self.r.alerts[0]["source"], "cc")
        self.assertNotIn("private-example", str(self.r.alerts))
        self.assertEqual(self.t.moments.qsize(), 1)
        self.t.last -= 95
        self.t.caption(DEFAULTS[0], "new Breach strategy")
        self.assertEqual(len(self.r.alerts), 1)

    async def test_cc_inactive_ignored(self):
        self.assertFalse(self.r.manage({"op": "cc", "channel": DEFAULTS[0], "text": "New farm"})["ok"])
        self.assertFalse(self.r.alerts)

    async def test_archive_points_only_to_current_stream(self):
        self.t.get = AsyncMock(return_value=[
            {"id": "77", "stream_id": "other"},
            {"id": "80", "stream_id": "active", "created_at": "2026-01-01T00:00:00Z"}])
        a = {"at": 1767225600 + 3723}
        self.t.moments.put_nowait(("0", {"id": "active"}, a))
        job = asyncio.create_task(self.t.archives())
        await asyncio.sleep(0)
        job.cancel()
        await asyncio.gather(job, return_exceptions=True)
        self.assertEqual(a["vod"], "https://www.twitch.tv/videos/80?t=1h1m3s")

    async def test_device_read_only_and_rotation(self):
        self.t.tokens = None
        self.t.call = AsyncMock(side_effect=[{"user_code": "USER", "device_code": "private", "expires_in": 100, "interval": 5},
                                             Problem("authorization_pending"), {"access_token": "aa", "refresh_token": "bb"}])
        with patch("asyncio.sleep", new_callable=AsyncMock):
            await self.t.authorize()
        self.assertEqual(self.t.call.await_args_list[0].kwargs["form"], {"scopes": "user:read:chat"})
        self.assertNotIn("private", json.dumps(self.r.view()))
        self.run.save = Mock()
        self.t.call = AsyncMock(side_effect=[Problem("api", 401), {"access_token": "cc", "refresh_token": "dd"},
                                             {"client_id": self.run.client, "user_id": "reader", "scopes": [SCOPE]}])
        await self.t.validate()
        self.assertEqual(self.t.call.await_args_list[1].args[0], AUTH + "token")
        self.run.save.assert_called_once_with({"access_token": "cc", "refresh_token": "dd"})

    async def test_rate_limit_waits(self):
        self.t.blocked = time.time() + 120
        with patch("asyncio.to_thread") as http, self.assertRaises(Problem) as caught:
            await self.t.get("streams", user_id="42")
        self.assertGreater(caught.exception.wait, 110)
        http.assert_not_called()

    async def test_priority_to_jewel(self):
        self.run.signal("x", "title", "new Breach farm")
        self.run.signal("y", "cc", "WTB jewel 7% cast speed for 3 div")
        self.run.pending = list(reversed(self.r.alerts))
        with patch("asyncio.sleep", new_callable=AsyncMock), patch("modules.radar.desktop.toast", return_value=True) as emit:
            await self.run.notify()
            title, body = emit.call_args.args
            self.assertIn("Procura", title)
            self.assertIn("7% cast speed", body)
            self.assertIn("3 div", body)
            self.assertIn("CC", body)

    async def test_grouped_notification(self):
        self.r.config["notify"] = True
        with patch.object(self.run, "notify", new_callable=AsyncMock) as notify:
            self.run.signal("x", "title", "new Contagion build")
            self.run.signal("y", "title", "new Breach farm")
            await self.run.notifier
            self.assertEqual(len(self.r.alerts), 2)
            self.assertEqual(len(self.run.pending), 2)
            notify.assert_awaited_once()


class PhoneAlerts(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.r, self.run = local()
        self.p = self.r.phone
        self.p.topic = "poe2-" + "1" * 32
        self.p.enabled = True

    def test_independent_filters(self):
        event = dict(kind="market", intent="seeking", jewel=True, channel="abc", source="tip")
        for key in ("jewel", "@abc", "tip"):
            self.p.exclude = [key]
            self.assertFalse(self.p.accepts(event))
        self.p.exclude = ["bought", "seeking", "strategy", "build", "@xyz", "team"]
        self.assertTrue(self.p.accepts(event))
        self.assertTrue(self.p.accepts(dict(event, intent="bought")))
        self.assertFalse(self.p.accepts(dict(event, jewel=False)))
        self.assertFalse(self.p.accepts(dict(event, jewel=False, intent="bought")))
        self.p.exclude = []
        self.assertTrue(self.p.accepts(dict(kind="build", channel="xyz", source="title")))
        self.assertTrue(self.p.accepts(dict(kind="strategy", channel="xyz", source="chat")))
        self.p.enabled = False
        self.assertFalse(self.p.accepts(event))

    def test_topic_only_on_request_and_filters_persist(self):
        from modules.radar.mobile import Phone
        self.assertNotIn(self.p.topic, json.dumps(self.r.manage({"op": "status"})))
        self.assertEqual(self.r.manage({"op": "phone-topic"})["topic"], self.p.topic)
        def protect(raw, decrypt=False):
            return raw[1:] if decrypt else b"!" + raw
        with patch("modules.radar.mobile.os") as system, patch("modules.radar.desktop.protect", protect), \
                patch("modules.radar.service.write") as writer:
            system.name = "nt"
            for bad in (None, ["wrong"], "cc", ["@../x"], [None], [["tip"]]):
                with self.assertRaises(ValueError):
                    self.r.manage({"op": "phone-save", "enabled": True, "exclude": bad})
            writer.assert_not_called()
            self.r.manage({"op": "phone-save", "enabled": True, "exclude": ["@abc", "cc", "build"]})
            raw = writer.call_args.args[1]
            with patch.object(Path, "is_file", return_value=True), patch.object(Path, "read_bytes", return_value=raw):
                saved = Phone(self.p.path.parent)
            self.assertEqual(saved.view(), self.p.view())
            self.assertEqual(saved.topic, self.p.topic)
            changed = self.r.manage({"op": "phone-topic", "rotate": True})
            self.assertNotEqual(saved.topic, changed["topic"])
            self.assertFalse(changed["phone"]["enabled"])
        with patch.object(Path, "unlink", autospec=True) as unlink, patch.object(Path, "is_file", return_value=False):
            self.r.manage({"op": "forget"})
            self.assertCountEqual([c.args[0].name for c in unlink.call_args_list], [
                "radar-next.json", "radar-search.dpapi", "radar-phone.dpapi", "radar.dpapi", "radar.json"])
            self.assertFalse(self.r.phone.topic)

    async def test_push_without_windows_and_no_raw_text(self):
        with patch("modules.radar.mobile.publish", return_value=("sent", 0)) as post, \
                patch("asyncio.sleep", new_callable=AsyncMock):
            a = self.run.signal("abc", "cc", "buying jewel 5% cast speed for 8 div PRIVATE info")
            a["vod"] = "https://www.twitch.tv/videos/456?t=0h1m20s"
            self.run.signal("abc", "title", "New Breach farm PRIVATE info")
            await self.run.sender
            self.assertEqual(post.call_count, 2)
            first, second = [c.args[1] for c in post.call_args_list]
            self.assertNotIn("PRIVATE", str([first, second]))
            self.assertEqual(first["click"], a["vod"])
            self.assertIn("8 div", first["message"])
            self.assertEqual(second["click"], "https://www.twitch.tv/abc")
            self.assertIsNone(self.run.notifier)
            self.assertEqual(self.p.result, "sent")

    async def test_recheck_pending_before_sending(self):
        with patch("modules.radar.mobile.publish") as post, patch("asyncio.sleep", new_callable=AsyncMock):
            self.run.signal("abc", "title", "New Spark build")
            self.p.exclude = ["build"]
            await self.run.sender
            self.run.signal("abc", "title", "New Breach farm")
            self.r.stop()
            await self.run.sender
            post.assert_not_called()

    def test_publish_json_and_rate_limit(self):
        from modules.radar import mobile
        with patch.object(mobile.http.client, "HTTPSConnection") as https:
            conn = https.return_value
            response = conn.getresponse.return_value
            response.status = 200
            response.read.return_value = json.dumps(dict(topic=self.p.topic, id="a", event="message")).encode()
            outcome = self.r.manage({"op": "phone-test"})
            self.assertEqual(outcome["phoneTest"], "sent")
            https.assert_called_once_with("ntfy.sh", timeout=7)
            self.assertEqual(conn.request.call_args.args, ("POST", "/"))
            self.assertEqual(json.loads(conn.request.call_args.kwargs["body"])["topic"], self.p.topic)
            with self.assertRaises(ValueError):
                self.r.manage({"op": "phone-test"})
            response.status = 429
            response.getheader.return_value = "300"
            self.assertEqual(self.p.send(self.r, self.p.topic), "limit")
            self.assertEqual(self.p.send(self.r, self.p.topic), "limit")
            self.assertEqual(conn.request.call_count, 2)
            self.assertGreaterEqual(self.p.retry - self.p.at, 300)


class Voice(unittest.TestCase):
    def setUp(self):
        from modules.radar import speech
        self.speech = speech
        self.r, self.run = local()
        self.run.loop = Mock()
        self.run.caption = Mock()
        self.run.stream_ids = {name: str(i) for i, name in enumerate(DEFAULTS[:5])}
        self.run.update(status="live", checked=int(time.time()), online={n: "poe" for n in DEFAULTS[:5]})
        self.pcm = bytes(192000)
        self.session = "a" * 32

    def voice(self, i=0, session=None):
        return self.speech.transcribe(self.r, DEFAULTS[i], session or self.session, self.pcm)

    def test_recognizes_original_language_only(self):
        engine = self.speech.Engine()
        engine.model = Mock()
        np = Mock()
        np.max.return_value = .2
        np.frombuffer.return_value.astype.return_value = unittest.mock.MagicMock()
        with patch.dict("sys.modules", numpy=np):
            for language, original in (("en", "New farming strategy"), ("pt", "Nova estratégia de farm")):
                segment = Mock(text=original, no_speech_prob=.1, avg_logprob=-.2, compression_ratio=1.)
                engine.model.transcribe.return_value = ([segment], None)
                self.assertEqual(engine.recognize(self.pcm, language), {"state": "speech", language: original})
                self.assertEqual(engine.model.transcribe.call_args.kwargs["language"], language)

    def test_portuguese_alert_and_language_switch(self):
        name = DEFAULTS[0]
        line = "nova estratégia de farm em Breach"
        self.run.update(languages={name: "pt"})
        with patch.object(self.speech.engine, "recognize", side_effect=[
                {"state": "speech", "pt": line}, {"state": "speech", "en": "new build"}]) as decode:
            self.voice()
            decode.assert_called_with(self.pcm, "pt")
            self.assertEqual(self.run.loop.call_soon_threadsafe.call_args.args[2], line)
            self.run.update(languages={name: "en"})
            self.voice()
            decode.assert_called_with(self.pcm, "en")
            self.assertEqual(self.run.loop.call_soon_threadsafe.call_args.args[2], "new build")

    def test_exclude_all_seventeen_and_sources(self):
        from modules.radar.mobile import checked, TYPES, SOURCES
        choices = [*TYPES, *SOURCES, *("@" + n for n in DEFAULTS)]
        self.assertEqual(checked(choices), sorted(choices))
        with self.assertRaises(ValueError):
            checked(choices + ["@extra"])

    def test_channel_isolation_and_ownership(self):
        with patch.object(self.speech.engine, "recognize", side_effect=[
                {"state": "speech", "en": "buying sapphire"},
                {"state": "speech", "en": "New Breach farm"},
                {"state": "speech", "en": "with cast speed"}]):
            self.voice()
            self.assertEqual(self.voice(0, "b" * 32)["state"], "taken")
            self.voice(1, "c" * 32)
            self.voice()
        self.assertEqual(self.run.loop.call_soon_threadsafe.call_args.args[2], "buying sapphire with cast speed")
        self.assertNotIn("sapphire", json.dumps(self.r.view()))
        self.assertEqual(self.run.loop.call_soon_threadsafe.call_args.args[-2:], ("voice", "0"))
        self.r.manage({"op": "voice-stop", "channel": DEFAULTS[0], "session": self.session})
        self.assertEqual(self.r.view()["voices"], [DEFAULTS[1]])

    def test_three_active_no_fourth_and_stale(self):
        with patch.object(self.speech.engine, "recognize", return_value={"state": "quiet"}) as engine:
            for i in range(3):
                self.assertEqual(self.voice(i)["state"], "quiet")
            self.assertEqual(self.voice(3)["state"], "full")
            self.assertEqual(self.voice(5)["state"], "offline")
            self.run.voices.slots[DEFAULTS[0]]["at"] -= 24
            self.assertEqual(self.voice(3)["state"], "quiet")
            self.assertEqual(engine.call_count, 4)
            self.assertEqual(self.voice(3, "bad")["state"], "invalid")
            for raw in (bytes(1), bytes(240000)):
                self.assertEqual(self.speech.transcribe(self.r, DEFAULTS[1], self.session, raw)["state"], "invalid")

    def test_discard_if_stream_changes(self):
        def replaced(_, language):
            self.run.stream_ids[DEFAULTS[0]] = "replacement"
            return {"state": "speech", "en": "New Spark build"}
        with patch.object(self.speech.engine, "recognize", side_effect=replaced):
            self.assertEqual(self.voice()["state"], "offline")
            self.run.loop.call_soon_threadsafe.assert_not_called()

    def test_voice_filter_does_not_send_quotes(self):
        from modules.radar.mobile import notification
        a = self.run.signal(DEFAULTS[0], "voice", "I bought a ring with attack speed for 5 divine orbs PRIVATE")
        self.assertEqual(a["source"], "voice")
        self.assertEqual(a["detail"], "")
        self.assertIn("attack speed", notification(a)["message"])
        self.assertNotIn("PRIVATE", str(a))
        self.r.phone.topic, self.r.phone.enabled = "test", True
        self.assertTrue(self.r.phone.accepts(a))
        self.r.phone.exclude = ["voice"]
        self.assertFalse(self.r.phone.accepts(a))
        self.assertNotIn("PRIVATE", notification(a)["message"])
