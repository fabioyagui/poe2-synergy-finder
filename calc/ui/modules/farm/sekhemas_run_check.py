"""Regression checks for observations, account isolation and decisions."""
import unittest
from unittest.mock import patch

from .sekhemas import Guide, settings, evaluate
from .sekhemas_run import Trial, effective
from .sekhemas_plan import plan


def seal(x=0):
    return dict(base="Seal Relic", x=x, y=0, mods=["20% increased quantity of Relics dropped by Monsters"])


class TrialCheck(unittest.TestCase):
    def test_hover_obstruction_disappearance_and_return(self):
        trial = Trial()
        for x in [0, 0, 2]:
            trial.observe(dict(kind="altar", cells=[[x, 0], [x+1, 0]], relic=seal(x), clearGrid=False))
        trial.observe(dict(kind="altar", cells=[], clearGrid=False))
        view = trial.snapshot()["altar"]
        self.assertEqual(len(view["relics"]), 2)
        self.assertEqual(len(view["cells"]), 4)
        self.assertFalse(view["empty"])
        for _ in range(2):
            trial.observe(dict(kind="altar", cells=[], clearGrid=True))
        empty = trial.snapshot()["altar"]
        self.assertTrue(empty["empty"])
        self.assertEqual(empty["relics"], [])
        self.assertEqual(len(empty["previous"]["relics"]), 2)
        trial.observe(dict(kind="altar", cells=[[0, 0], [1, 0]], clearGrid=True))
        view = trial.snapshot()["altar"]
        self.assertFalse(view["empty"])
        self.assertIsNone(view["previous"])
        self.assertEqual(view["relics"], [])

    def test_honour_and_shop_refresh(self):
        trial = Trial()
        trial.observe(dict(kind="hud", hud=dict(current=300, maximum=3000, water=550, gold=0)))
        trial.observe(dict(kind="rooms", hud=dict(floor=3)))
        self.assertEqual(trial.snapshot()["honourPct"], 10)
        self.assertEqual(trial.snapshot()["hud"]["gold"], 0)
        shop = dict(kind="shop", stock=[dict(name="Restore Honour", price=10, amount=300)])
        trial.observe(shop)
        state = effective(settings({}), trial.snapshot())
        self.assertNotIn("water", trial.hud)
        self.assertEqual(state["floor"], 3)
        self.assertEqual(evaluate(state, shop)["buy"], [])
        self.assertEqual(evaluate(state, dict(shop, water=10))["buy"], [0])
        manual = effective(settings(dict(honour=100, autoFloor=False, floor=2)), trial.snapshot())
        self.assertEqual(manual["floor"], 2)
        self.assertEqual(evaluate(manual, dict(shop, water=10))["buy"], [])
        with patch("time.time", return_value=trial.times["current"]+95):
            self.assertIsNone(effective(settings({}), trial.snapshot())["honour"])
        trial.observe(dict(kind="hud", hud=dict(current=0, maximum=3000)))
        self.assertEqual(trial.snapshot()["honourPct"], 0)
        trial.observe(dict(kind="altar", cells=[]))
        self.assertFalse(trial.hud)

    def test_no_mixing_games_and_corrections(self):
        guide = Guide()
        guide.client = 11
        sid = guide.snapshot()["run"]["id"]
        request = dict(op="relic", trialId=sid, **seal())
        guide.action(request, 0)
        guide.trial().observe(dict(kind="hud", hud=dict(current=10, maximum=100)))
        for bad in [dict(x=3), dict(y=3), dict(x=-1), dict(x=1), dict(mods=[5]), dict(base="unknown")]:
            with self.assertRaises(ValueError):
                guide.action({**request, **bad}, 0)
        guide.client = 22
        with self.assertRaises(ValueError):
            guide.action(request, 0)
        self.assertFalse(guide.snapshot()["run"]["altar"]["relics"])
        self.assertFalse(guide.snapshot()["run"]["hud"])
        guide.client = 11
        guide.action(dict(op="clear"), 0)
        self.assertEqual(len(guide.snapshot()["run"]["altar"]["relics"]), 1)
        guide.action(dict(op="forget", trialId=sid, x=0, y=0), 0)
        self.assertFalse(guide.snapshot()["run"]["altar"]["relics"])
        guide.action(dict(op="reset", state={}), 0)
        self.assertFalse(guide.snapshot()["run"]["hud"])

    def test_map_effects_and_relic_strategy(self):
        trial = Trial()
        trial.observe(dict(kind="rooms", afflictions=["Orb of Negation"], boons=["Hare Foot"]))
        trial.observe(dict(kind="rooms", relicEffects=["+25% to Honour Resistance"]))
        state = settings(dict(goal="relics", water=100))
        stock = [dict(name="Hare Foot", price=70), dict(name="Enchanted Urn", price=70)]
        self.assertEqual(plan(state, stock=stock)["buy"], [1])
        self.assertEqual(plan(effective(state, trial.snapshot()), stock=stock)["buy"], [])
        rooms = [dict(room="Ritual Trial", reward="Gold Key", affliction="Forgotten Traditions"),
                 dict(room="Ritual Trial", reward="Merchant")]
        self.assertEqual(plan(state, options=rooms)["rooms"][0]["index"], 1)
        trial.observe(dict(kind="altar", cells=[]))
        self.assertFalse(trial.snapshot()["afflictions"])
