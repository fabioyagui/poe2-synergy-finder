"""Offline service tests with a synthetic append-only Client.txt and private SQLite."""
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from . import sekhemas_service as module
from .sekhemas_service import Service


class ServiceCheck(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.db = root / "data/hideout/sekhemas-service.db"
        self.log = root / "logs/Client.txt"
        self.log.parent.mkdir()
        self.log.touch()
        target = patch.object(module, "_target", return_value=(self.log, 1234))
        self.target = target.start()
        self.addCleanup(target.stop)
        self.service = Service(self.db)

    def action(self, action, client=101, **fields):
        self.service.action(dict(op="service", action=action, **fields), client)

    def append(self, line):
        with self.log.open("ab") as out:
            out.write(line.encode())

    def notify(self, name, action="joined", pid=1234):
        self.append(f"2027/01/02 10:15:16 722455 13ca12b9 [INFO Client {pid}] : {name} has {action} the area.\r\n")

    def test_active_and_new_only(self):
        self.notify("OldName")
        self.service.watch(101)
        self.target.assert_not_called()
        self.assertFalse(self.db.exists())
        self.action("start")
        self.service.watch(101)
        self.assertEqual(self.service.snapshot()["suggestions"], [])
        self.notify("Foreign", pid=5678)
        self.notify("Élodie_X")
        self.append("[INFO Client 1234] @From Chat: Someone has joined the area.\n")
        self.append("[INFO Client 1234] : Chat: Someone has joined the area.\n")
        self.append("[INFO Client 1234] : Secret message\n")
        self.service.watch(202)
        self.assertEqual(self.service.snapshot()["suggestions"], [])
        self.service.watch(101)
        self.service.watch(101)
        view = self.service.snapshot()
        self.assertEqual(view["suggestions"], ["Élodie_X"])
        self.assertEqual(view["players"], [])
        self.assertEqual(view["step"], 0)
        self.target.assert_called_once_with(101)
        self.action("step", step=1)
        for item in ("Élodie_X", "Foreign", "OldName", "Secret message", "Chat", "Someone"):
            self.assertNotIn(item.encode(), self.db.read_bytes())
        self.action("end")
        self.notify("LaterName")
        self.service.watch(101)
        self.assertEqual(self.service.snapshot()["suggestions"], [])
        self.action("start", client=202)
        self.service.watch(202)
        self.target.assert_called_with(202)
        self.assertEqual(self.service.snapshot()["suggestions"], [])

    def test_partial_lines_and_leaving(self):
        self.action("start", client=None)
        self.target.assert_not_called()
        self.service.watch(101)
        self.append("[INFO Client 1234] : Hero has joi")
        self.service.watch(101)
        self.assertFalse(self.service.snapshot()["suggestions"])
        self.append("ned the area.\n")
        self.notify("Other")
        self.service.watch(101)
        self.assertEqual(self.service.snapshot()["suggestions"], ["Hero", "Other"])
        self.action("add", name="hero", paid=True, amount=999)
        player = self.service.snapshot()["players"][0]
        self.assertEqual(player, dict(name="hero", paid=False, amount=0, here=True))
        self.assertEqual(self.service.snapshot()["suggestions"], ["Other"])
        self.notify("Hero", "left")
        self.notify("Other", "left")
        self.service.watch(101)
        self.assertFalse(self.service.snapshot()["players"][0]["here"])
        self.assertFalse(self.service.snapshot()["suggestions"])
        self.notify("Hero")
        self.service.watch(101)
        self.assertTrue(self.service.snapshot()["players"][0]["here"])
        self.assertFalse(self.service.snapshot()["players"][0]["paid"])

    def test_long_lines_and_suggestion_bound(self):
        self.action("start")
        self.action("add", name="First")
        self.notify("First")
        self.append("X"*4096)
        self.service.watch(101)
        self.notify("InvalidSuffix")
        self.service.watch(101)
        self.assertEqual(self.service.snapshot()["suggestions"], [])
        for n in range(25):
            self.notify(f"Name{n}")
        self.service.watch(101)
        view = self.service.snapshot()
        self.assertEqual(view["suggestions"], [f"Name{n}" for n in range(13, 25)])
        self.assertTrue(view["players"][0]["here"])

    def test_guide_integration(self):
        from .sekhemas import Guide
        guide = Guide(service=self.service)
        guide.client = 101
        guide.action(dict(op="service", action="start"), None)
        self.notify("First")
        self.service.watch(101)
        self.assertEqual(guide.snapshot()["service"]["suggestions"], ["First"])
        guide.action(dict(op="service", action="add", name="First"), None)
        self.assertFalse(guide.snapshot()["service"]["players"][0]["paid"])
        guide.action(dict(op="service", action="paid", name="First", paid=True, amount=2.5), None)
        self.assertEqual(guide.snapshot()["service"]["players"][0]["amount"], 2.5)
        self.assertFalse(guide.snapshot()["active"])

    def test_log_truncation_missing_and_rotation(self):
        self.log.unlink()
        self.action("start")
        self.notify("Initial")
        self.service.watch(101)
        self.notify("InArea")
        self.service.watch(101)
        self.assertEqual(self.service.snapshot()["suggestions"], ["InArea"])
        self.log.write_bytes(b"")
        self.service.watch(101)
        self.assertEqual(self.service.snapshot()["suggestions"], [])
        self.notify("NewName")
        self.service.watch(101)
        self.assertEqual(self.service.snapshot()["suggestions"], ["NewName"])
        self.log.rename(self.log.with_suffix(".old"))
        self.notify("Rotated")
        self.service.watch(101)
        self.assertEqual(self.service.snapshot()["suggestions"], [])
        self.notify("Now")
        self.service.watch(101)
        self.assertEqual(self.service.snapshot()["suggestions"], ["Now"])

    def test_manual_guide(self):
        self.assertFalse(self.service.snapshot()["active"])
        self.action("start", price=1.5, currency="divine")
        pt, en = self.service.snapshot(), self.service.snapshot("en")
        self.assertEqual(len(pt["steps"]), len(en["steps"]))
        self.assertIn("comunidade", pt["steps"][0]["detail"])
        self.assertIn("unverified", en["steps"][0]["detail"])
        self.assertEqual(en["lang"], "en")
        self.assertTrue(all(s["title"] and s["detail"] for s in en["steps"]))
        self.action("step", step=len(en["steps"])-1)
        self.assertEqual(self.service.snapshot()["step"], len(en["steps"])-1)
        self.action("step", step=0)
        self.assertEqual(self.service.snapshot()["step"], 0)
        self.action("end")
        self.assertFalse(self.service.snapshot()["active"])

    def test_payment_persistence_only_when_confirmed(self):
        self.action("start", price=2)
        self.action("price", price=12.75, currency="chaos")
        self.action("add", name="Person")
        self.action("add", name="Test")
        self.action("paid", name="Test", paid=True, amount=10)
        self.action("paid", name="Person", paid=True)
        self.action("price", price=14)
        self.notify("Test")
        self.notify("NotConfirmed")
        self.service.watch(101)
        self.action("step", step=2)
        view = Service(self.db).snapshot()
        self.assertEqual(view["currency"], "chaos")
        self.assertEqual(view["price"], 14)
        self.assertEqual(view["step"], 2)
        self.assertEqual(view["players"], [dict(name="Person", paid=True, amount=12.75, here=False),
                                           dict(name="Test", paid=True, amount=10, here=False)])
        self.assertEqual(view["suggestions"], [])
        self.action("paid", name="Person", paid=False)
        self.action("remove", name="Person")
        self.action("end")
        self.action("start", currency="exalted")
        self.assertEqual(self.service.snapshot()["players"], [])
        with closing(sqlite3.connect(self.db)) as db:
            history = list(db.execute("SELECT service,action,state FROM history ORDER BY id"))
        self.assertEqual(len({r[0] for r in history}), 2)
        self.assertEqual(sum(r[1] == "paid" for r in history), 3)
        self.assertFalse(any("NotConfirmed" in r[2] or "here" in r[2] for r in history))
        self.assertEqual(json.loads(history[-2][2])["players"][0]["amount"], 10)

    def test_reject_bad_changes_without_mutation(self):
        with self.assertRaises(ValueError):
            self.action("add", name="Foo")
        self.action("start")
        self.action("add", name="Foo")
        self.action("paid", name="Foo", paid=True, amount=3)
        for action, fields in (
            ("start", {}), ("invite", {}), ("step", dict(step=False)), ("step", dict(step=-1)),
            ("step", dict(step=100)), ("add", dict(name="FOO")), ("add", dict(name=" ")),
            ("add", dict(name="A"*33)), ("add", dict(name="A\nB")), ("add", dict(name=123)),
            ("paid", dict(name="foo", paid=1)), ("paid", dict(name="foo", paid=True, amount=-1)),
            ("paid", dict(name="Absent", paid=True)), ("remove", dict(name="Absent")),
            ("price", dict(currency="chaos")), ("price", dict(currency="other")),
            ("price", dict(price=float("nan"))), ("price", dict(price=True)),
            ("price", dict(price=float("inf"))), ("price", dict(price=-1)),
        ):
            with self.subTest(action=action, fields=fields):
                before = self.service.snapshot()
                with self.assertRaises(ValueError):
                    self.action(action, **fields)
                self.assertEqual(self.service.snapshot(), before)
        for name in ("B", "C", "D", "E"):
            self.action("add", name=name)
        with self.assertRaises(ValueError):
            self.action("add", name="F")
        self.assertEqual(len(self.service.snapshot()["players"]), 5)
        self.action("remove", name="E")
        self.action("add", name="F")
        self.assertEqual(self.service.snapshot()["players"][-1]["name"], "F")


if __name__ == "__main__":
    unittest.main()
