"""Provas sem rede e sem modificar a sessão do Windows ou o servidor do jogador."""
import asyncio
import io
import json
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
        self.assertEqual(len(set(channels(DEFAULTS))), 15)
        self.assertIn("xthefarmerx", DEFAULTS)
        self.assertIn("empyriangaming", DEFAULTS)
        self.assertTrue({"ds_lily", "guythatdies"} <= set(DEFAULTS))
        self.assertEqual(channels(["https://www.twitch.tv/Fubgun/", "@Zizaran"]), ["fubgun", "zizaran"])
        for bad in ([], DEFAULTS + ["extra"], ["a", "@A"], ["x?url"], [None], ["foo.test/a"]):
            with self.assertRaises(ValueError):
                channels(bad)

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

    async def test_fifteen_chats_handoff_and_close(self):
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
        self.assertEqual(self.t.authenticated.await_count, 15)
        self.assertEqual(self.t.moments.qsize(), 1)
        a.close.assert_awaited_once()
        b.close.assert_awaited_once()
        for call in self.t.authenticated.await_args_list:
            self.assertEqual(call.args[0], API + "eventsub/subscriptions")
            self.assertEqual(call.kwargs["obj"]["type"], "channel.chat.message")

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
