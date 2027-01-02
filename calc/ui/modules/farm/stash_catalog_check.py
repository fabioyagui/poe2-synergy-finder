"""Testes isolados. Não acessam janela, clipboard, OCR, Electron ou servidor reais."""
import ctypes
import io
import json
import unittest
from unittest.mock import Mock, patch

if __package__:
    from . import stash_catalog as sc
else:
    import stash_catalog as sc


JEWEL = ("Item Class: Jewels\nRarity: Rare\nSpirit Glisten\nRuby\n--------\nItem Level: 80\n"
         "--------\n7% increased Attack Speed\n14% increased Critical Damage Bonus")
RELIC = "Rarity: Magic\nBountiful Seal Relic\n--------\nItem Level: 81"
RECT = [-1900, 50, 1800, 1000]
GAME = (41, RECT, [.25, .7])
MOUSE = [450, 700]


def clipboard():
    clip = object.__new__(sc._Clipboard)
    clip.window = None
    clip.sequence = 100
    clip.foreground = Mock(return_value=GAME)
    clip.user, clip.kernel = Mock(), Mock()
    clip.user.GetClipboardSequenceNumber.return_value = 100
    clip.user.GetForegroundWindow.return_value = 41
    clip.user.GetClipboardOwner.return_value = 41
    clip.raw = ctypes.create_string_buffer((JEWEL + "\0").encode("utf-16-le"))
    clip.kernel.GlobalSize.return_value = len(clip.raw)
    clip.kernel.GlobalLock.return_value = ctypes.addressof(clip.raw)
    return clip


class ClipboardCheck(unittest.TestCase):
    def test_item(self):
        self.assertEqual(sc._item(JEWEL.replace("\n", "\r\n")), JEWEL)
        self.assertEqual(sc._item(RELIC), RELIC)
        for invalid in ("", "random text", JEWEL + "\n" + RELIC, "Rarity: Rare\nRuby",
                        JEWEL.replace("Rare", "test"), JEWEL + "a" * sc.MAX_TEXT):
            self.assertIsNone(sc._item(invalid))

    def test_only_new_game_copies(self):
        clip = clipboard()
        self.assertEqual(clip.sample(), (RECT, MOUSE, None))
        clip.foreground.return_value = None
        clip.user.GetClipboardSequenceNumber.return_value = 101
        self.assertEqual(clip.sample(), (None, None, None))
        clip.foreground.return_value = GAME
        clip.user.GetClipboardSequenceNumber.return_value = 102
        self.assertIsNone(clip.sample()[2])
        clip.foreground.return_value = (41, RECT, None)
        clip.user.GetClipboardSequenceNumber.return_value = 103
        self.assertIsNone(clip.sample()[2])
        clip.foreground.return_value = GAME
        self.assertIsNone(clip.sample()[2])
        clip.user.OpenClipboard.assert_not_called()
        clip.user.GetClipboardSequenceNumber.return_value = 104
        clip.user.OpenClipboard.side_effect = [False, True]
        self.assertIsNone(clip.sample()[2])
        self.assertEqual(clip.sample(), (RECT, MOUSE, JEWEL))
        self.assertIsNone(clip.sample()[2])
        clip.user.CloseClipboard.assert_called_once()
        clip.kernel.GlobalUnlock.assert_called_once()

    def test_other_owner_and_focus_change(self):
        clip = clipboard()
        clip.sample()
        clip.user.GetClipboardSequenceNumber.return_value = 101
        clip.user.GetClipboardOwner.return_value = 99
        clip._pid = Mock(side_effect=[1234, 5678])
        self.assertIsNone(clip.sample()[2])
        clip.user.GetClipboardData.assert_not_called()
        clip.user.GetClipboardOwner.return_value = 41
        clip.user.GetClipboardSequenceNumber.return_value = 102
        clip.user.GetForegroundWindow.side_effect = [41, 42]
        self.assertIsNone(clip.sample()[2])
        self.assertEqual(clip.user.CloseClipboard.call_count, 2)


class LaunchCheck(unittest.TestCase):
    def test_local_overlay(self):
        with (patch.object(sc.Path, "is_file", return_value=True),
              patch.dict(sc.os.environ, {"ELECTRON_RUN_AS_NODE": "1"}),
              patch.object(sc.subprocess, "Popen") as spawn):
            sc._launch(8790)
        self.assertTrue(sc.OVERLAY.is_absolute())
        self.assertEqual(spawn.call_args.args[0], [str(sc.EXE), str(sc.OVERLAY), "--home=http://127.0.0.1:8790"])
        self.assertNotIn("ELECTRON_RUN_AS_NODE", spawn.call_args.kwargs["env"])


class CatalogCheck(unittest.TestCase):
    def setUp(self):
        self.catalog = sc.Catalog()
        self.reader = self.enterContext(patch.object(sc, "_Clipboard")).return_value
        self.launch = self.enterContext(patch.object(sc, "_launch"))
        self.process = self.launch.return_value
        self.process.poll.return_value = None
        self.thread = self.enterContext(patch.object(sc.threading, "Thread"))
        self.enterContext(patch.object(sc.time, "sleep"))
        self.ocr = self.enterContext(patch.object(sc, "_hover_reader")).return_value

    def test_session_stop_and_start(self):
        c = self.catalog
        c.start(8790, hover=False)
        session = c.session
        self.assertTrue(session)
        self.assertFalse(c.snapshot()["hover"])
        c._record(JEWEL, "copy", MOUSE)
        c.start(8790)
        self.launch.assert_called_once_with(8790)
        self.thread.assert_called_once()
        c.stop()
        self.process.terminate.assert_called_once()
        self.assertFalse(c.snapshot()["active"])
        self.assertEqual(c.snapshot()["items"], [dict(id=1, text=JEWEL, source="copy", x=450, y=700)])
        self.launch.side_effect = OSError
        c.start(8790)
        self.assertEqual(c.snapshot()["error"], "overlay")
        self.assertEqual(c.snapshot()["seq"], 1)
        self.launch.side_effect = None
        c.start(8790)
        self.assertTrue(c.snapshot()["hover"])
        self.assertNotEqual(c.session, session)
        self.assertEqual(c.snapshot()["seq"], 0)
        c._record(RELIC, "copy", None)
        self.assertEqual(c.snapshot(1)["items"], [])
        self.assertEqual(c.snapshot(1, session)["items"][0]["text"], RELIC)

    def test_history_and_pagination(self):
        c = self.catalog
        c._record("random text", "copy", MOUSE)
        for _ in range(580):
            c._record(JEWEL, "copy", MOUSE)
        page = c.snapshot()
        self.assertEqual(page["seq"], 580)
        self.assertEqual(len(page["items"]), 64)
        self.assertTrue(page["more"])
        self.assertEqual(page["items"][0]["id"], 5)
        self.assertEqual(c.snapshot(68)["items"][0]["id"], 69)
        self.assertFalse(c.snapshot(579)["more"])
        for _ in range(10):
            c._record(JEWEL + "x"*16000, "copy", MOUSE)
        self.assertLess(len(json.dumps(c.snapshot(580))), 100000)

    def test_clipboard_and_overlay_exit(self):
        c = self.catalog
        c.start(8790)
        self.reader.sample.return_value = (RECT, MOUSE, JEWEL)
        self.process.poll.side_effect = [None, 0, 0]
        c._watch(self.process, self.reader)
        self.assertEqual(c.seq, 1)
        self.assertFalse(c.snapshot()["active"])
        self.assertIsNone(c.snapshot()["rect"])
        self.assertIsNone(c.error)
        self.process.terminate.assert_not_called()

    def test_timeout(self):
        c = self.catalog
        c.start(8790)
        c.last -= sc.IDLE
        c.snapshot()
        c._watch(self.process, self.reader)
        self.assertEqual(c.error, "idle")
        self.reader.sample.assert_not_called()
        self.process.terminate.assert_called_once()

    def test_hover_focus_and_fallback(self):
        c = self.catalog
        c.start(8790)
        self.ocr.poll.side_effect = [RELIC, None, JEWEL, RuntimeError]
        c._watch_hover(self.process, Mock(side_effect=[GAME, None, None, GAME, GAME, GAME]))
        self.ocr.poll.assert_called_with(RECT, MOUSE)
        self.ocr.poll.assert_any_call(None, None)
        self.ocr.close.assert_called_once()
        self.assertEqual(c.snapshot()["items"], [dict(id=1, text=JEWEL, source="ocr", x=450, y=700)])
        self.assertTrue(c.snapshot()["active"])
        self.assertTrue(c.snapshot()["ocrError"])
        self.assertFalse(c.snapshot()["hover"])

    def test_hover_after_stop(self):
        c = self.catalog
        c.start(8790)
        self.ocr.poll.side_effect = lambda *_: (c.stop(), JEWEL)[1]
        c._watch_hover(self.process, Mock(return_value=GAME))
        self.assertFalse(c.snapshot()["active"])
        self.assertEqual(c.seq, 0)
        self.ocr.close.assert_called_once()


class HttpCheck(unittest.TestCase):
    def setUp(self):
        self.catalog = self.enterContext(patch.object(sc, "catalog"))
        self.h = h = Mock(command="POST", path=sc.BASE)
        h.server.server_address = ("127.0.0.1", 8790)
        h.own_page.return_value = True
        h.headers = {"Host": "127.0.0.1:8790", "Origin": "http://127.0.0.1:8790", "X-Hideout": "farm"}
        h.send_error.side_effect = lambda status: status
        h.answer.side_effect = lambda result: result

    def post(self, body):
        self.h.rfile = io.BytesIO(body)
        self.h.headers["Content-Length"] = str(len(body))
        return sc.handle(self.h)

    def test_gate(self):
        self.assertEqual(self.post(b"?" * 1025), 413)
        for body in [b"bad", b"{}", b'{"op":"start","hover":1}', b'{"op":"paste"}']:
            self.assertEqual(self.post(body), 400)
        start = b'{"op":"start"}'
        self.h.headers.pop("Origin")
        self.assertEqual(self.post(start), 403)
        self.h.headers["Origin"] = "https://elsewhere"
        self.assertEqual(self.post(start), 403)
        self.h.headers["Origin"] = "http://127.0.0.1:8790"
        self.h.headers.pop("X-Hideout")
        self.assertEqual(self.post(start), 403)
        self.catalog.start.assert_not_called()
        self.h.own_page.return_value = False
        self.h.command = "GET"
        self.assertEqual(sc.handle(self.h), 403)
        self.catalog.snapshot.assert_not_called()

    def test_paths(self):
        self.post(b'{"op":"start","hover":false}')
        self.catalog.start.assert_called_once_with(8790, False)
        self.post(b'{"op":"stop"}')
        self.catalog.stop.assert_called_once()
        self.h.command = "GET"
        self.h.path = sc.BASE + "?after=17&session=cafe"
        sc.handle(self.h)
        self.catalog.snapshot.assert_called_with(17, "cafe")
        self.h.path = sc.BASE + "?after=-3"
        self.assertEqual(sc.handle(self.h), 400)


if __name__ == "__main__":
    unittest.main()
