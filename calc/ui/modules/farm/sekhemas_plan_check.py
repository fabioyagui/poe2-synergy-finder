"""Offline checks. Run with python -B sekhemas_plan_check.py."""
import copy
import itertools
import json
import random
import unittest

if __package__:
    from .sekhemas_plan import AFFLICTIONS, BOONS, REWARDS, ROOMS, plan
else:
    from sekhemas_plan import AFFLICTIONS, BOONS, REWARDS, ROOMS, plan


def room(reward="", affliction="", kind="Ritual Trial", **kw):
    return dict(room=kind, reward=reward, affliction=affliction, **kw)


def offer(name, price, **kw):
    return dict(name=name, price=price, **kw)


def first(*rooms, **state):
    return plan({"water": 240, "honour": 80, **state}, rooms)["rooms"][0]["index"]


class RoomChecks(unittest.TestCase):
    def test_catalog(self):
        self.assertEqual((len(ROOMS), len(REWARDS), len(BOONS), len(AFFLICTIONS)), (9, 15, 39, 47))
        for pool in (ROOMS, REWARDS, BOONS, AFFLICTIONS):
            for label, entry in pool.items():
                self.assertEqual(len(entry["scores"]), 4, label)
                self.assertTrue(entry["pt"] and entry["en"], label)
        self.assertIn("Outside of Time", ROOMS)
        self.assertIn("Honour Galai", REWARDS)
        self.assertIn("Pledge to Kochai", REWARDS)
        self.assertIn("Golden Cache", REWARDS)

    def test_goals(self):
        gold, heal = room("Gold Key"), room("Honour Tabana")
        self.assertEqual(first(gold, heal, goal="farm"), 0)
        self.assertEqual(first(gold, heal, goal="safe", honour=12), 1)
        self.assertEqual(first(gold, heal, goal="nohit", honour=1), 0)
        self.assertEqual(first(gold, heal, goal="safe", honour=12, afflictions=["Haemorrhage"]), 0)
        self.assertEqual(first(gold, heal, goal="safe", honour=12, water=0), 0)
        self.assertEqual(first(room(kind="Hourglass Trial"), room(kind="Escape Trial"), goal="speed"), 1)
        self.assertEqual(first(room(kind="Escape Trial"), room(kind="Ritual Trial"), floor=4, goal="nohit"), 1)

    def test_visibility_and_penalties(self):
        self.assertEqual(first(room("Gold Key", "?"), room("Silver Key")), 1)
        self.assertEqual(first(room("Gold Key", visible=False), room("Bronze Key")), 1)
        hidden = plan({"afflictions": ["Purple Smoke"]}, [room("Gold Key")])
        self.assertEqual(hidden["rooms"][0]["affliction"], "?")
        self.assertEqual(first(room(exits=1), room(exits=3)), 1)
        self.assertEqual(first(room("Gold Key", "Spiked Exit"), room("Bronze Key")), 1)
        self.assertEqual(first(room("Gold Key", "Spiked Exit"), room("Bronze Key"),
                               boons=["Dekhara’s Necklace"]), 0)
        self.assertEqual(first(room("Gold Key", "Ghastly Scythe"), room("Silver Key"),
                               boons=["Dekhara's Necklace"]), 1)
        self.assertEqual(first(room("Gold Key", "Ghastly Scythe"), room("Silver Key"),
                               boons=["Crystal Shard"]), 0)
        self.assertEqual(first(room("Gold Key", "Deadly Snare", "Gauntlet Trial"),
                               room("Silver Key"), boons=["Imperial Seal"]), 0)
        self.assertEqual(first(room("Gold Key", "Gate Toll"), room("Bronze Key"),
                               afflictions=["Myriad Aspersions"]), 1)
        self.assertEqual(first(room("Large Sacred Water Fountain"), room("Bronze Key"),
                               afflictions=["Unquenched Thirst"]), 1)
        self.assertEqual(first(room("Merchant"), room("Bronze Key"), water=0), 1)
        self.assertEqual(first(room("Merchant"), room("Silver Key"), afflictions=["Winter Drought"]), 0)

    def test_languages_and_layout_metadata(self):
        options = [room("Merchant", exits=1, pos=[0.27, 0.16]), room(None, "?")]
        untouched = copy.deepcopy(options)
        for lang, expected in (("en", "Only one exit"), ("pt", "Só uma saída")):
            rows = plan(dict(water=100, floor=2, lang=lang), options)["rooms"]
            self.assertEqual(rows[0]["pos"], options[0]["pos"])
            self.assertIn(expected, rows[0]["reason"])
            self.assertIn("Balbala", rows[0]["reason"])
            self.assertGreater(rows[0]["score"], rows[1]["score"])
        self.assertEqual(options, untouched)


class MerchantChecks(unittest.TestCase):
    def test_sample_and_preservation(self):
        stock = [offer("Restore Honour", 88, amount=232), offer("Assassin’s Blade", 140),
                 offer("Fountain of Youth", 158), offer("Ornate Dagger", 158, pos=[0.2, 0.4]),
                 offer("Incense Relic", 220)]
        original = copy.deepcopy(stock)
        result = plan({"water": 613, "honour": 46, "floor": 2, "lang": "en"}, stock=stock)
        self.assertEqual((result["cost"], result["remaining"]), (544, 69))
        self.assertEqual(result["buy"], [3, 0, 1, 2])
        self.assertIn("232", result["stock"][0]["reason"])
        self.assertEqual(result["stock"][3]["pos"], [0.2, 0.4])
        self.assertEqual(stock, original)
        self.assertTrue(all(r["reason"] for r in result["stock"]))
        json.dumps(result)

    def test_abstention(self):
        stock = [offer("Hare Foot", None), offer("Ornate Dagger", -3), offer("Unknown", 10),
                 offer("Fright Mask", True), offer("Sanguine Vial", 50.5), offer("Restore Honour", 3)]
        self.assertEqual(plan({"water": 500}, stock=stock)["buy"], [])
        unknown = plan({"water": None}, stock=[offer("Hare Foot", 0)])
        self.assertEqual((unknown["cost"], unknown["remaining"], unknown["buy"]), (0, None, []))
        self.assertEqual(plan({"water": 0}, stock=[offer("Hare Foot", 0)])["buy"], [0])
        self.assertEqual(plan({}, [None], [None])["stock"][0]["buy"], False)

    def test_budget_optimizes_combinations(self):
        # Either one high priority or two medium priorities that add up to more.
        stock = [offer("Hare Foot", 100), offer("Ornate Dagger", 60), offer("Sanguine Vial", 40)]
        self.assertEqual(plan({"goal": "speed", "water": 100}, stock=stock)["buy"], [1, 2])
        stock = [offer("Hare Foot", 90), offer("HARE FOOT", 50), offer("Fright Mask", 40)]
        self.assertEqual(plan({"water": 190}, stock=stock)["buy"], [1, 2])
        self.assertEqual(plan({"water": 190, "boons": ["hare foot"]}, stock=stock)["buy"], [2])

    def test_gift_is_not_an_unlimited_discount(self):
        free = [offer("Hare Foot", 0), offer("Ornate Dagger", 0), offer("Imperial Seal", 30)]
        self.assertEqual(len(plan({"water": 80, "boons": ["Balbala's Gift"]}, stock=free)["buy"]), 1)
        gift = [offer("Balbala's Gift", 320), offer("Ornate Dagger", 250)]
        self.assertEqual(plan({"water": 800}, stock=gift)["buy"], [1])

    def test_status_and_specials(self):
        heal = offer("Restore Honour", 50, amount=180)
        stock = [heal, offer("Hare Foot", 50)]
        def buy(**state):
            return plan(dict(water=50, **state), stock=stock)["buy"]
        self.assertEqual(buy(goal="safe", honour=15), [0])
        self.assertEqual(buy(goal="safe", honour=100), [1])
        self.assertEqual(buy(goal="nohit", honour=1), [1])
        self.assertEqual(buy(honour=15, afflictions=["Glass Shard"]), [0])
        self.assertEqual(buy(honour=15, afflictions=["Unassuming Brick", "Haemorrhage"]), [])
        self.assertEqual(buy(honour=15, afflictions=["Branded Balbalakh"]), [1])
        stock = [offer("Black Pearl", 10), offer("Scrying Crystal", 10), offer("Enchanted Urn", 10)]
        self.assertEqual(buy(boons=["Imperial Seal", "All-Seeing Eye"], afflictions=["Orb of Negation"]), [])
        stock = [offer("Ornate Dagger", 0), offer("Hare Foot", 0), offer("Hare Foot", 1)]
        self.assertEqual(buy(boons=["Balbala's Gift"]), [1])
        stock = [offer("Sanguine Vial", 30), offer("Assassin's Blade", 10)]
        self.assertEqual(buy(boons=["Silver Chalice"]), [1])
        self.assertEqual(buy(boons=["Silver Tongue"]), [0, 1])
        stock = [offer("Hare Foot", 30), offer("Silver Tongue", 10)]
        self.assertEqual(buy(), [1, 0])

    def test_against_exhaustive_search(self):
        rng = random.Random(1234)
        pool = ["Ornate Dagger", "Fright Mask", "Hare Foot", "Sanguine Vial", "Sacred Mirror",
                "Scrying Crystal", "Lustrous Pearl", "Imperial Seal"]
        for goal in ("farm", "safe", "speed", "nohit"):
            for _ in range(30):
                water = rng.randrange(200)
                stock = [offer(rng.choice(pool), rng.randrange(120)) for i in range(7)]
                result = plan(dict(goal=goal, water=water), stock=stock)
                rows = result["stock"]
                best = (0, 0)
                for n in range(1, len(rows) + 1):
                    for subset in itertools.combinations(rows, n):
                        if len({s["name"] for s in subset}) != n:
                            continue
                        cost = sum(s["price"] for s in subset)
                        if cost <= water:
                            best = max(best, (sum(s["score"] for s in subset), -cost))
                chosen = [r for r in rows if r["buy"]]
                self.assertEqual(len({r["name"] for r in chosen}), len(chosen))
                self.assertEqual((sum(r["score"] for r in chosen), -result["cost"]), best)
                self.assertEqual(sum(r["price"] for r in chosen), result["cost"])
                self.assertGreaterEqual(result["remaining"], 0)


if __name__ == "__main__":
    unittest.main()
