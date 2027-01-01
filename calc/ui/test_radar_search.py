"""Testes locais de pesquisas e alertas, sem Twitch, notificações ou credenciais reais."""
import asyncio
import json
import time
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

from test_radar import local, Twitch, DEFAULTS
from modules.radar.mentions import Mentions, COOLDOWN, DAY


class MentionSearch(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.r, self.run = local()
        self.name = DEFAULTS[0]
        self.run.stream_ids = {self.name: "abc"}
        self.t = Twitch(self.run)
        self.t.live = {"0": {"id": "abc"}}
        self.t.by_id = {"0": self.name}
        self.t.last = time.monotonic()
        self.save = Mock()
        for p in (patch("modules.radar.service.write", self.save),
                  patch("modules.radar.desktop.protect", side_effect=lambda raw, decrypt=False: raw[1:] if decrypt else b"!" + raw)):
            p.start()
            self.addCleanup(p.stop)

    def find(self, q, **kw):
        return self.r.manage(dict(op="search", query=q, **kw))

    def watch(self, q="Trial of Chaos, Trialmaster", **kw):
        return self.r.manage(dict(op="watch", query=q, **kw))["watches"][0]

    def test_search_regular_messages_and_clean_text(self):
        self.run.signal(self.name, "chat", "Sapphire Jewel with cast speed @someone https://foo.invalid", author="secret")
        self.assertFalse(self.r.alerts)
        self.assertNotIn("Sapphire", str(self.r.view()))
        found = self.find("joia velocidade de conjuração", group="chat")
        self.assertEqual(found["total"], 1)
        for term in ("secret", "someone", "foo.invalid", "actor", "words"):
            self.assertNotIn(term, str(found))
        self.assertEqual(self.find("safira attack speed")["total"], 0)
        self.assertEqual(self.find("safira", group="speech")["total"], 0)
        self.assertEqual(self.find("safira", channel=DEFAULTS[1])["total"], 0)
        self.assertEqual(self.find("aura, SAFIRA")["total"], 1)

    def test_surrounding_context_and_vod_do_not_mix_streams(self):
        self.run.signal(self.name, "voice", "first reason")
        self.run.signal(DEFAULTS[1], "voice", "another voice")
        self.run.signal(self.name, "voice", "Trial of Chaos")
        self.run.signal(self.name, "voice", "currency rewards")
        self.r.search.archive(self.name, "abc", "79", int(time.time()) - 3900)
        found = self.find("templo do caos", group="speech")["results"][0]
        self.assertEqual(found["before"], "first reason")
        self.assertEqual(found["after"], "currency rewards")
        self.assertIn("videos/79?t=1h4m", found["link"])
        self.run.stream_ids[self.name] = "def"
        self.run.signal(self.name, "voice", "Trialmaster")
        row = self.find("Trialmaster")["results"][0]
        self.assertFalse(row["link"])
        self.assertNotIn("before", row)

    def test_rule_is_protected_and_duplicate_does_not_multiply(self):
        first = self.watch(channel=self.name)
        self.assertEqual(first, self.watch(channel=self.name))
        path, data = self.save.call_args.args
        self.assertEqual(path.name, "radar-search.dpapi")
        self.assertTrue(data.startswith(b"!"))
        with patch.object(Path, "is_file", return_value=True), patch.object(Path, "read_bytes", return_value=data):
            loaded = Mentions(Path("test"))
        self.assertEqual(loaded.rules[first["id"]], first)
        self.r.manage(dict(op="unwatch", id=first["id"]))
        self.assertFalse(self.r.view()["watches"])

    def test_expiry_source_restrictions_and_clear(self):
        now = int(time.time())
        self.watch(group="speech", channel=self.name)
        self.assertIsNone(self.run.signal(DEFAULTS[1], "cc", "trial of chaos"))
        self.assertIsNone(self.run.signal(self.name, "chat", "trial of chaos", author="test"))
        self.r.search.backfill([dict(channel=self.name, source="voice", text="trial of chaos", at=now - 3700),
                                dict(channel=self.name, source="voice", text="trial of chaos", at=now - DAY)])
        self.assertFalse(self.r.alerts)
        self.assertEqual(self.find("trial", hours=1)["total"], 2)
        self.assertEqual(self.find("trial", hours=6)["total"], 3)
        self.r.manage({"op": "search-clear"})
        self.assertEqual(self.find("trial")["total"], 0)
        self.assertTrue(self.r.search.rules)

    def test_chat_moderation_and_opt_out(self):
        def say(actor, text, mid):
            self.t.message(dict(broadcaster_user_id="0", chatter_user_id=actor, message_id=mid,
                                message={"text": text}))
        say("111", "ultimatum", "a")
        say("222", "ultimatum", "b")
        self.t.message(dict(broadcaster_user_id="0", message_id="a", target_user_id="111"), "channel.chat.message_delete")
        self.assertEqual(self.find("ultimatum")["total"], 1)
        say("222", "!radar off", "c")
        say("222", "ultimatum", "d")
        self.assertFalse(self.find("ultimatum")["total"])
        say("222", "!radar on", "e")
        say("222", "ultimatum", "f")
        self.assertEqual(self.find("ultimatum")["total"], 1)
        self.t.message(dict(broadcaster_user_id="0"), "channel.chat.clear")
        self.assertFalse(self.find("ultimatum")["total"])

    def test_invalid_requests(self):
        for data in ({"query": ""}, {"query": "(.*)"}, {"query": "a,,b"}, {"query": "x"*200},
                     {"query": "crit", "channel": "unknown"}, {"query": "crit", "group": "bogus"},
                     {"query": "https://example.org"}, {"query": "a", "hours": 200}):
            with self.assertRaises(ValueError):
                self.r.manage(dict(op="search", **data))

    def test_independent_voice_and_chat_cooldowns(self):
        self.watch()
        clock = int(time.time())
        with patch("time.time", return_value=clock):
            self.assertEqual(self.run.signal(self.name, "chat", "trial of chaos", author="a")["kind"], "search")
            self.assertIsNone(self.run.signal(self.name, "chat", "Trialmaster", author="b"))
            self.assertIsNotNone(self.run.signal(self.name, "voice", "trialmaster"))
            self.assertIsNone(self.run.signal(self.name, "cc", "trialmaster"))
        with patch("time.time", return_value=clock + COOLDOWN):
            self.assertIsNotNone(self.run.signal(self.name, "chat", "trialmaster", author="b"))

    async def test_push_one_mention_with_replay_and_no_raw_data(self):
        self.r.phone.enabled, self.r.phone.topic = True, "local"
        self.watch(channel=self.name)
        self.t.get = AsyncMock(return_value=[{"stream_id": "abc", "id": "79", "created_at": "2026-01-01T00:00:00Z"}])
        with patch("modules.radar.mobile.publish", return_value=("sent", 0)) as publish:
            self.t.message(dict(broadcaster_user_id="0", chatter_user_id="99", message={"text": "PRIVATE trial of chaos"}))
            job = asyncio.create_task(self.t.archives())
            await asyncio.sleep(0)
            job.cancel()
            await asyncio.gather(job, return_exceptions=True)
            await self.run.sender
            publish.assert_called_once()
            data = publish.call_args.args[1]
            self.assertIn("Trial of Chaos", data["message"])
            self.assertIn("videos/79?t=", data["click"])
            self.assertNotIn("PRIVATE", json.dumps(data))

    async def test_pause_rechecks_pending_phone(self):
        self.r.phone.enabled, self.r.phone.topic = True, "local"
        rule = self.watch("jewel cast speed")
        with patch("modules.radar.mobile.publish") as publish, patch("asyncio.sleep", new_callable=AsyncMock):
            self.run.signal(self.name, "voice", "jewel with cast speed")
            self.r.manage(dict(op="watch-toggle", id=rule["id"], enabled=False))
            await self.run.sender
            publish.assert_not_called()
        self.r.manage(dict(op="watch-toggle", id=rule["id"], enabled=True))
        self.r.phone.exclude = ["search"]
        hit = self.run.signal(DEFAULTS[1], "cc", "cast speed jewel")
        self.assertEqual(hit["kind"], "search")
        self.assertFalse(self.r.phone.accepts(hit))


    def test_only_earlier_summaries_no_repeat_alerts(self):
        now = int(time.time())
        self.watch()
        items = [dict(channel=self.name, source="voice", at=now-12, topic="Trial of Chaos",
                      private="raw", vod="https://www.twitch.tv/videos/55?t=1h0m1s")]
        with patch.object(Path, "is_file", return_value=True), patch.object(Path, "unlink") as remove, \
                patch.object(Path, "read_bytes", return_value=b"!" + json.dumps(items).encode()):
            self.r.search.resume(DEFAULTS)
            remove.assert_called_once()
        row = self.find("trial")["results"][0]
        self.assertTrue(row["summary"])
        self.assertNotIn("raw", str(row))
        self.assertFalse(self.r.alerts)
        self.assertIsNotNone(self.run.signal(self.name, "voice", "trial of chaos"))

    async def test_past_clip_search_no_alert(self):
        from datetime import datetime, timezone
        from modules.radar.signals import GAME
        self.watch("chaos loot")
        previous = datetime.fromtimestamp(time.time() - 600, timezone.utc).isoformat()
        row = dict(title="chaos loot", id="example", game_id=GAME, broadcaster_id="0", created_at=previous)
        self.t.get = AsyncMock(return_value=[row, row])
        with patch("asyncio.sleep", side_effect=asyncio.CancelledError):
            with self.assertRaises(asyncio.CancelledError):
                await self.t.clips()
        results = self.find("chaos loot", group="titles")
        self.assertEqual(results["total"], 1)
        self.assertEqual(results["results"][0]["link"], "https://clips.twitch.tv/example")
        self.assertFalse(self.r.alerts)

    def test_limit_and_untrusted_link(self):
        for i in range(60):
            self.r.search.remember(self.name, "cc", "search jewel " + str(i), replay="https://example.invalid")
        response = self.find("jewel")
        self.assertEqual(response["total"], 60)
        self.assertEqual(len(response["results"]), 50)
        self.assertFalse(response["results"][0]["link"])
