"""From calc/ui run python -B -m unittest modules.farm.sekhemas_check."""
import os
from pathlib import Path
import unittest
from unittest.mock import patch

import cv2
import numpy as np

from . import sekhemas as sk
from . import sekhemas_read as vision
from . import sekhemas_windows as windows


def frame(room, pos, column=1):
    return dict(kind="rooms", column=column, options=[dict(room=room, pos=pos)])


class Guidance(unittest.TestCase):
    def test_pinned_cards_and_unknown_affliction(self):
        rows = [
            ("RITUAL TRIAL", 140, 100, 120, 18), ("Awards Bronze Key", 120, 150, 160, 20),
            ("Afflicts you with Red Smoke on Entry", 45, 171, 310, 20),
            ("ESCAPE TRIAL", 540, 100, 120, 18), ("Contains Merchant", 520, 150, 160, 20),
            ("Afflicts you with xxxx on Entry", 445, 171, 310, 20)]
        cards = vision.parse(rows[::-1], 1000, 1000)
        self.assertEqual([(r["room"], r["reward"], r["affliction"]) for r in cards],
                         [("Ritual Trial", "Bronze Key", "Red Smoke"), ("Escape Trial", "Merchant", "?")])
        self.assertEqual(vision.parse(rows[:1], 1000, 1000), [])

    def test_remember_hovers_and_forget_old_columns(self):
        one = frame("Escape Trial", [.5, .2])
        two = sk.accumulate(one, frame("Chalice Trial", [.5, .31]))
        same = sk.accumulate(two, frame("Ritual Trial", [.501, .301]))
        self.assertEqual([r["room"] for r in same["options"]], ["Escape Trial", "Ritual Trial"])
        idle = sk.accumulate(same, dict(kind="rooms", options=[], column=None))
        self.assertEqual(len(idle["options"]), 2)
        changed = sk.accumulate(same, frame("Gauntlet Trial", [.57, .31], 2))
        self.assertEqual(len(changed["options"]), 1)
        self.assertEqual(sk.accumulate(same, {"kind":"shop"}), {"kind":"shop"})

    def test_budget_and_reset(self):
        guide = sk.Guide()
        guide.action(dict(op="config", state=dict(water=450, honour=70)), 0)
        rows = [dict(name="Ornate Dagger", price=110), dict(name="Incense Relic", price=100)]
        for money in (None, 100, 110):
            guide.action(dict(op="manual", kind="shop", water=money, rows=rows), 0)
            self.assertEqual(guide.snapshot()["buy"], [0] if money == 110 else [])
        rows[1]["price"] = None
        guide.action(dict(op="manual", kind="shop", water=400, rows=rows), 0)
        self.assertEqual(guide.snapshot()["buy"], [])
        free = sk.evaluate({}, dict(kind="shop", water=99, stock=[
            dict(name="Hare Foot", price=0), dict(name="Ornate Dagger", price=0)]))
        self.assertEqual(len(free["buy"]), 1)
        guide.action(dict(op="reset", state={"goal":"speed"}), 0)
        self.assertFalse(guide.reading)
        self.assertIsNone(guide.state["water"])
        self.assertEqual(guide.state["goal"], "speed")
        with self.assertRaises(ValueError):
            sk.settings({"water": -1})
        with self.assertRaises(ValueError):
            sk.settings({"honour": 101})

    def test_live_loop_hides_old_advice_and_does_not_mix_clients(self):
        a, b = (11, [-1000,0,1000,600], [.5,.4]), (22, [0,0,1000,600], [.5,.4])
        choices = [frame("Escape Trial", [.5,.3]), frame("Ritual Trial", [.5,.4]),
                   frame("Chalice Trial", [.5,.5]), None,
                   dict(kind="shop", water=160, stock=[dict(name="Hare Foot", price=150)])]
        view = [a, a, b, b, b, None]
        guide = sk.Guide()
        guide.turn = "abc"
        i = -1
        snapshots = []

        def tick(_):
            nonlocal i
            if i >= 0:
                snapshots.append(guide.snapshot())
            i += 1
            if i == len(view):
                guide.turn = ""

        def capture(hwnd):
            self.assertEqual(hwnd, view[i][0])
            return np.full((600, 1000, 3), 32*i, np.uint8)

        with patch.object(windows, "foreground", lambda: view[i]), patch.object(windows, "capture", capture), \
                patch.object(vision, "inspect", lambda *args: choices[i]), patch.object(sk.time, "sleep", tick), \
                patch.object(guide, "process") as process:
            process.poll.return_value = None
            guide._watch("abc")
        self.assertEqual([len(r["rooms"]) for r in snapshots[:3]], [1,2,1])
        self.assertEqual([r["open"] for r in snapshots], [True,True,True,False,True,False])
        self.assertEqual(snapshots[4]["buy"], [0])

    def test_non_map_does_not_trigger_ocr(self):
        self.assertIsNone(vision.inspect(np.zeros((900,1600,3), np.uint8), self.fail))

    def test_quiet_shop_retries_and_combat_keeps_normal_capture_rate(self):
        from . import sekhemas_chests, sekhemas_shop
        game = (11, [0,0,1000,600], [.5,.4])
        guide = sk.Guide()
        guide.turn = "test"
        frames = [20, 40, 40, 40, 40, 60, 80]
        clock = [0, .2, .5, 1, 2, 2.2, 2.4]
        delays, passes, samples = [], [], []
        i = -1

        def tick(delay):
            nonlocal i
            delays.append(delay)
            i += 1
            if i == len(frames):
                guide.turn = ""

        def inspect(*args):
            passes.append(i)
            samples.append((guide.rect, guide.snapshot()))
            if i == 1:
                return dict(kind="shop", partial=True, water=330, stock=[dict(name="Hare Foot", price=None)])
            if i == 5:
                return frame("Chalice Trial", [.5,.3])
            if i == 6:
                return dict(kind="hud", hud={"floor":2})
            return dict(kind="shop", water=330, stock=[dict(name="Hare Foot", price=150 if i == 0 else 220)])

        with patch.object(windows, "foreground", lambda: game), patch.object(windows, "capture",
                lambda _: np.full((600,1000,3),frames[i],np.uint8)), patch.object(vision, "inspect", inspect), \
                patch.object(sekhemas_shop, "shop_signature", lambda image: image[:,:,0] if i < 5 else None), \
                patch.object(sekhemas_chests, "is_paused", return_value=False), \
                patch.object(sk, "time") as timer, patch.object(guide, "process") as process:
            timer.monotonic.side_effect = lambda: clock[i]
            timer.sleep.side_effect = tick
            process.poll.return_value = None
            guide._watch("test")
        self.assertEqual(passes, [0,1,3,5,6])
        self.assertIsNone(samples[1][0])  # Old prices hidden while decoding.
        self.assertFalse(samples[2][1]["buy"])
        self.assertEqual(samples[3][1]["cost"], 220)
        self.assertEqual(delays[0], .32)
        self.assertEqual(delays[-1], .32)
        self.assertTrue(all(t < .32 for t in delays[1:-1]))

    def test_retries_only_when_something_can_be_read(self):
        self.assertEqual(sk._recheck_after({}, True), .75)
        self.assertEqual(sk._recheck_after(dict(kind="shop", water=None), True), .75)
        self.assertEqual(sk._recheck_after(dict(kind="shop", water=0), True), 4)
        reading = dict(kind="rooms", cards=[[.2,.3,.2,.2]])
        self.assertEqual(sk._recheck_after(reading, False), .75)
        self.assertEqual(sk._recheck_after(dict(reading, paused=True), False), 4)
        self.assertEqual(sk._recheck_after(dict(reading, preview=[{}]), False), 4)
        self.assertEqual(sk._recheck_after(dict(reading, options=[{}], partial=True), False), .75)
        self.assertEqual(sk._recheck_after(dict(kind="rooms", nodes=[[.5,.2]]), False), 4)

    @unittest.skipUnless(os.name == "nt" and os.getenv("SEKHEMAS_TEST_IMAGES"), "Optional local reference captures")
    def test_reference_maps(self):
        folder = Path(os.environ["SEKHEMAS_TEST_IMAGES"])
        def scan(file):
            return vision.inspect(cv2.imread(str(folder / file)), windows.ocr)
        pinned = scan("map.jpg")
        self.assertEqual([r["affliction"] for r in pinned["options"]],
                         ["Golden Smoke", "Purple Smoke", "Suspected Sympathiser"])
        future = scan("map2.png")
        self.assertEqual(len(future["nodes"]), 3)
        self.assertFalse(future["options"])
        self.assertEqual(future["preview"][0]["affliction"], "Dishonoured Tattoo")
        self.assertEqual(scan("boss.jpg")["options"][0]["room"], "Collapsing Cavern")
        self.assertEqual(len(scan("trial-map.png")["nodes"]), 3)
        hover = scan("room-tooltip.png")
        self.assertEqual(hover["water"], 219)
        self.assertEqual(hover["options"][0]["affliction"], "Red Smoke")
        self.assertEqual(hover["options"][0]["reward"], "Bronze Key")
        for file in ("boons.png", "afflictions.png"):
            self.assertIsNone(scan(file))
