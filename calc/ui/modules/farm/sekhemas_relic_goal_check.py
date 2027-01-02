"""Offline snapshots and live transitions for the 234% relic altar."""
import unittest

from .sekhemas_relic_goal import _ALL, _DEFAULT, _CELLS, relic_goal
from .sekhemas_run import Trial, footprint


def quantity(n):
    return f"{n}% increased quantity of Relics dropped by Monsters"


def piece(x, y, base, n=20):
    return dict(x=x, y=y, base=base, mods=[quantity(n)])


class GoalCheck(unittest.TestCase):
    def test_every_layout_reuses_all_nine(self):
        self.assertEqual(len(_ALL), 23)
        self.assertEqual(sum(b == "Urn Relic" for x, y, b in _DEFAULT), 5)
        for layout in _ALL:
            trial = Trial()
            for tile in layout:
                trial.put(piece(*tile))
            goal = trial.snapshot()["altar"]["goal"]
            self.assertTrue(goal["full"])
            self.assertEqual((goal["total"], goal["projected"], goal["perfect"]), (180, 234, 9))
            self.assertEqual(goal["need"], {})
            self.assertEqual(set.union(*(footprint(p) for p in goal["target"])), _CELLS)
            self.assertTrue(all(p["action"] == "keep" for p in goal["parts"]))
            self.assertIsNone(goal["observed"])

    def test_previous_four_seal_layout(self):
        trial = Trial()
        for x, y, base in _DEFAULT:
            if y != 1 or x < 2:
                trial.put(piece(x, y, base))
        for y in (1, 2):
            trial.put(dict(base="Tapestry Relic", x=2, y=y, mods=["+34% to Honour Resistance"]))
        g = trial.snapshot()["altar"]["goal"]
        self.assertEqual((g["total"], g["projected"]), (120, 156))
        self.assertEqual(g["need"], {"Urn Relic": 3})
        self.assertEqual([p["pos"] for p in g["parts"] if p["action"] == "swap"], ["C2", "C3"])
        self.assertEqual(g["target"], [dict(x=x, y=y, base=b) for x,y,b in _DEFAULT])

    def test_mixed_rolls_and_a_key_suffix(self):
        items = [piece(*tile) for tile in _DEFAULT]
        items[0]["mods"] = [quantity(19), "9% increased Movement Speed"]
        items[2]["mods"] = ["22% increased quantity of Keys dropped by Monsters"]
        items[4]["mods"] = [quantity(12)]
        goal = relic_goal(items, ["+234% increased quantity of Relics dropped by Monsters"])
        self.assertEqual(goal["total"], 151)
        self.assertEqual(goal["observed"], 234)
        self.assertEqual(goal["need"], {"Seal Relic": 1, "Urn Relic": 2})
        self.assertEqual([r["pos"] for r in goal["parts"][:3]], ["A2", "C2", "A1"])

    def test_partial_tooltips_and_clear(self):
        trial = Trial()
        for mods in ([], [quantity(21)], [quantity(5)], [quantity(20), quantity(19)],
                     ["20% increased maximum Honour"], ["1?% increased quantity of relics"]):
            trial.put({**piece(*_DEFAULT[0]), "mods": mods})
            g = trial.snapshot()["altar"]["goal"]
            self.assertEqual(g["parts"][0]["action"], "read")
            self.assertIsNone(g["need"])
            self.assertFalse(g["full"])
        trial.put(piece(*_DEFAULT[0]))
        trial.put(piece(*_DEFAULT[0]))
        trial.observe(dict(kind="altar", cells=[], clearGrid=False))
        self.assertEqual(trial.snapshot()["altar"]["goal"]["total"], 20)
        trial.put({**piece(*_DEFAULT[0]), "name": "Other Seal Relic", "mods": []})
        self.assertEqual(trial.snapshot()["altar"]["goal"]["total"], 0)
        trial.put(piece(*_DEFAULT[0]))
        trial.observe(dict(kind="rooms", hud=dict(floor=4), relicEffects=[quantity(234)]))
        trial.observe(dict(kind="altar", cells=[[0, 0], [1, 0]], clearGrid=True))
        g = trial.snapshot()["altar"]["goal"]
        self.assertEqual(g["parts"], [])
        self.assertIsNone(g["observed"])
        trial.put(piece(*_DEFAULT[0], n=17), manual=True)
        trial.put(piece(*_DEFAULT[0]))
        self.assertEqual(trial.snapshot()["altar"]["goal"]["total"], 17)


if __name__ == "__main__":
    unittest.main()
