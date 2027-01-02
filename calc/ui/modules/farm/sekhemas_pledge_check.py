"""Offline tests. Reference captures are opt-in and never enter the diary."""
import os
import unittest
from unittest.mock import patch

import cv2
import numpy as np

from .sekhemas import evaluate
from .sekhemas_pledge import KEY, PAIRS, LOSE_BAD, LOSE_BOON, RANDOM_BAD, RANDOM_BOON, canonical
from .sekhemas_read import inspect, read_map
from .sekhemas_windows import ocr

FIRST = [("Restore 579 of your Honour", "Remove Diverted River"),
         ("Gain Adrenaline Vial", "Gain Hungry Fangs"), (RANDOM_BOON, RANDOM_BAD)]
SECOND = [(KEY, PAIRS[KEY]), (LOSE_BAD, LOSE_BOON), ("Remove Rapid Quicksand", RANDOM_BAD)]


def advice(pairs, **state):
    offers = [dict(index=i, gain=gain, cost=cost) for i, (gain, cost) in enumerate(pairs)]
    return evaluate(dict({"goal": "relics", "floor": 3, "water": 22, "honour": 79}, **state),
                    dict(kind="pledge", offers=offers))


class Pledge(unittest.TestCase):
    def test_both_relic_farm_screens(self):
        for rows in (FIRST, SECOND):
            view = advice(rows)
            self.assertTrue(view["complete"])
            self.assertIsNone(view["pick"])
            self.assertEqual([r["action"] for r in view["offers"]], ["skip"]*3)
            self.assertEqual([(r["gain"],r["cost"]) for r in view["offers"]], rows)
            self.assertIn("Feche", view["hint"])
        self.assertIn("Enchanted Urn", advice(SECOND, boons=["Enchanted Urn"])["offers"][1]["reason"])

    def test_context_changes_the_outcome(self):
        self.assertEqual(advice(FIRST, honour=18)["pick"], 0)
        for state in [dict(afflictions=["Haemorrhage"]), dict(goal="nohit"),
                      dict(relicEffects=["Cannot restore Honour"])]:
            self.assertIsNone(advice(FIRST, honour=18, **state)["pick"])
        self.assertIsNone(advice(FIRST, honour=None)["pick"])
        self.assertEqual(advice(SECOND, goal="farm", honour=89)["pick"], 0)
        rows = [FIRST[0], ("Gain Enchanted Urn", "Gain Rusted Mallet"), FIRST[2]]
        self.assertEqual(advice(rows)["pick"], 1)
        self.assertIsNone(advice(rows, afflictions=["Glass Shard"])["pick"])
        self.assertIsNone(advice(rows, boons=["Enchanted Urn"])["pick"])

    def test_no_guessing_or_partial_acceptance(self):
        self.assertEqual(canonical("Cain a random Minor Boon", "gain"), RANDOM_BOON)
        self.assertEqual(canonical("Gain Hungry Fangs", "gain"), "")
        for text in ("Restore 1.5 Honour", "Gain 5-7 Sacred Water", "Restore ? Honour", "abc123"):
            self.assertEqual(canonical(text, "gain"), "")
        for remainder in [[], [("", RANDOM_BAD)], [(RANDOM_BOON, "unrelated text")]]:
            view = advice(FIRST[:2] + remainder, honour=15)
            self.assertFalse(view["complete"])
            self.assertIsNone(view["pick"])
            self.assertFalse(any(row["action"] == "take" for row in view["offers"]))
            self.assertNotIn("unrelated", str(view))

    def test_actual_title_only_or_penalty_only_layout(self):
        a, b, c = [.5, .44], [.5, .54], [.56, .54]
        grid = dict(nodes=[a,b], future=[c], edges=[[b,c]], column=3, step=.107, center=.5)
        def read(title, pos, penalty=False):
            def lines(im):
                h, w = im.shape[:2]
                x, y = int(w*pos[0]), int(h*(pos[1]-.09))
                return [(title, x-75, y, 150, 20)] + (
                    [("Afflicts you with Winter Drought on Entry", x-170, y+55, 340, 19)] if penalty else [])
            with patch("modules.farm.sekhemas_read.read_hud", return_value={"water": 0}):
                return read_map(np.zeros((720, 1280, 3), np.uint8), lines, grid, pos)
        row = read("GAUNTLET TRIAL", a)
        self.assertEqual(evaluate({}, row)["target"], b)
        self.assertIsNone(evaluate({}, row)["confirmed"])
        row = read("ESCAPE TRIAL", a, True)
        self.assertEqual(row["options"][0]["affliction"], "Winter Drought")
        self.assertEqual(evaluate({}, row)["target"], a)
        self.assertFalse(evaluate({}, row)["complete"])
        future = read("RITUAL TRIAL", c)
        self.assertFalse(future["options"])
        self.assertEqual(future["preview"][0]["pos"], c)

    @unittest.skipUnless(os.getenv("SEKHEMAS_PLEDGE_A") and os.getenv("SEKHEMAS_PLEDGE_B"), "optional Windows captures")
    def test_game_captures(self):
        for name, expected in (("A", FIRST), ("B", SECOND)):
            im = cv2.imread(os.environ["SEKHEMAS_PLEDGE_"+name])
            for f in (1., .8, .5):
                with self.subTest(name=name, scale=f):
                    result = inspect(cv2.resize(im, None, fx=f, fy=f, interpolation=cv2.INTER_AREA), ocr)
                    self.assertEqual(result["kind"], "pledge")
                    self.assertFalse(result["partial"])
                    self.assertEqual([(r["gain"], r["cost"]) for r in result["offers"]], expected)
            self.assertIsNone(inspect(im, lambda _: []))
            if name == "A":
                im[500:645, 781:1078] = 0
                result = inspect(im, ocr)
                self.assertTrue(result["partial"])
                self.assertEqual(result["offers"][1]["cost"], "")
                self.assertEqual(result["offers"][2]["cost"], RANDOM_BAD)
                self.assertIsNone(evaluate(dict(honour=10), result)["pick"])
