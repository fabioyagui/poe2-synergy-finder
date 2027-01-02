"""Offline checks. Run with python -B sekhemas_plan_check.py."""
import copy
import itertools
import json
import random
import unittest

if __package__:
    from .sekhemas_plan import AFFLICTIONS, BOONS, REWARDS, ROOMS, plan, vision
else:
    from sekhemas_plan import AFFLICTIONS, BOONS, REWARDS, ROOMS, plan, vision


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

    def test_gauntlet_preference_and_relic_hunting(self):
        gauntlet = room("Merchant", kind="Gauntlet Trial")
        ritual = room("Bronze Key")
        self.assertEqual(first(gauntlet, ritual, goal="relics"), 1)
        self.assertEqual(first(gauntlet, ritual, goal="relics", avoidGauntlet=False), 0)
        self.assertEqual(first(gauntlet, ritual, goal="relics", boons=["Moment's Peace"]), 1)
        self.assertEqual(first(gauntlet, goal="relics"), 0)
        for lang, word in (("pt", "relíquias"), ("en", "relic drops")):
            options = [room(kind="Chalice Trial"), room(kind="Hourglass Trial")]
            for result in plan(dict(goal="relics", lang=lang), options)["rooms"]:
                self.assertIn(word, result["reason"])

    def test_imperial_seal_softens_preference(self):
        gauntlet = room(kind="Gauntlet Trial")
        options = [gauntlet, room()]
        def score(seal, avoid):
            state = dict(goal="relics", boons=["Imperial Seal"] if seal else [], avoidGauntlet=avoid)
            return plan(state, [gauntlet])["rooms"][0]["score"]
        self.assertLess(score(True, False) - score(True, True), score(False, False) - score(False, True))
        self.assertEqual(first(*options, goal="relics", boons=["Imperial Seal"]), 1)
        self.assertEqual(first(*options, goal="relics", boons=["Imperial Seal"], avoidGauntlet=False), 0)
        self.assertIn("alavancas", plan({}, [gauntlet])["rooms"][0]["reason"])

    def test_urgent_shrine_and_relic_risks_outweigh_avoidance(self):
        shrine = room("Honour Tabana", kind="Gauntlet Trial")
        for affliction in ("Orb of Negation", "Forgotten Traditions", "Ghastly Scythe"):
            self.assertEqual(first(room(kind="Gauntlet Trial"), room("Gold Key", affliction), goal="relics"), 0)
        self.assertEqual(first(shrine, room("Gold Key"), goal="relics", honour=18), 0)
        self.assertEqual(first(shrine, room("Gold Key"), goal="relics", honour=18, water=4), 1)
        self.assertEqual(first(shrine, room("Gold Key"), goal="relics", honour=18,
                               afflictions=["Haemorrhage"]), 1)
        chosen = plan(dict(goal="relics", water=30, honour=18), [shrine, room("Gold Key")])["rooms"][0]
        self.assertIn("cura", chosen["reason"])

    def test_map_effects_only_from_active_afflictions(self):
        empty = vision(None)
        self.assertFalse(any(empty.values()))
        self.assertEqual(empty, vision(["Tattered Blindfold", "Iron Manacles"]))
        self.assertEqual(empty, plan({}, [room("Gold Key", "Veiled Sight")])["vision"])
        for effect, flag in (("Purple Smoke", "hiddenAffliction"), ("Red Smoke", "hiddenRoom"),
                             ("Golden Smoke", "hiddenReward"), ("Black Smoke", "shorter"),
                             ("Deceptive Mirror", "randomRoom")):
            self.assertEqual(vision([effect.lower(), effect]), {**empty, flag: True, "names": [effect]})
        blind = vision("Veiled Sight")
        for field in ("hiddenAll", "hiddenRoom", "hiddenReward", "hiddenAffliction"):
            self.assertTrue(blind[field])
        self.assertTrue(vision(["Golden Smoke", "Purple Smoke", "Red Smoke"])["hiddenAll"])

    def test_concealed_rooms_and_open_exits(self):
        state = {"relicEffects": ["Rooms are unknown on the Trial Map"]}
        result = plan(state, [room("Gold Key", exits=1), room("Bronze Key", exits=3)])
        self.assertTrue(result["vision"]["hiddenAll"])
        self.assertEqual(result["vision"]["names"], ["Relic"])
        self.assertEqual(result["rooms"][0]["index"], 1)
        for row in result["rooms"]:
            self.assertFalse(row["visible"])
            self.assertEqual(row["affliction"], "?")
            self.assertNotIn("rota legível", row["reason"])
        self.assertFalse(vision([], ["Rooms are unknown"])["hiddenAll"])

    def test_partial_visibility_keeps_known_comparisons(self):
        self.assertEqual(first(room("Gold Key", "Spiked Exit"), room("Bronze Key"),
                               afflictions=["Golden Smoke"]), 1)
        self.assertEqual(first(room("Bronze Key"), room("Gold Key", kind="Gauntlet Trial"),
                               afflictions=["Red Smoke"]), 1)
        result = plan({"afflictions": ["Purple Smoke"]}, [room("Bronze Key"), room("Gold Key")])
        self.assertEqual(result["rooms"][0]["index"], 1)
        self.assertIn("Aflição oculta", result["rooms"][0]["reason"])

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
    def test_relic_run_saves_water_instead_of_buying_filler(self):
        stock = [offer("Restore Honour", 200, amount=289), offer("Ornate Dagger", 360),
                 offer("Honoured Challenger", 280), offer("Moment's Peace", 320), offer("Glowing Orb", 420)]
        for lang, word in (("pt", "próximo andar"), ("en", "next floor")):
            state = dict(goal="relics", water=1249, honour=round(3107/3155*100), lang=lang)
            result = plan(state, stock=stock)
            self.assertEqual((result["buy"], result["cost"], result["remaining"]), ([1], 360, 889))
            self.assertIn("98%", result["stock"][0]["reason"])
            self.assertIn(word, result["waterNote"])
            self.assertIn(word, result["stock"][3]["reason"])
            self.assertEqual(plan(dict(state, boons=["Ornate Dagger"]), stock=stock)["buy"], [])

    def test_reserve_tracks_prices_and_expires_at_the_last_floor(self):
        stock = [offer("Hare Foot", 320), offer("Enchanted Urn", 360)]
        state = dict(goal="relics", water=730, floor=2, honour=87)
        saved = plan(state, stock=stock)
        self.assertEqual(saved["buy"], [1])
        self.assertEqual(saved["remaining"], 370)
        self.assertIn("próximo andar", saved["stock"][0]["reason"])
        for change in (dict(water=1040), dict(floor=4), dict(afflictions=["Winter Drought"]), dict(honour=24)):
            self.assertEqual(plan(dict(state, **change), stock=stock)["buy"], [1, 0])
        drought = plan(dict(state, afflictions=["Winter Drought"]), stock=stock)
        self.assertIn("zera", drought["waterNote"])
        self.assertIn("Último andar", plan(dict(state, floor=4), stock=stock)["waterNote"])

    def test_paid_heal_threshold_preserves_free_and_urgent_healing(self):
        def heal(honour, price, **extra):
            return plan(dict(water=260, honour=honour, **extra),
                        stock=[offer("Restore Honour", price, amount=289)])["buy"]
        self.assertEqual(heal(90, 200), [])
        self.assertEqual(heal(89, 200), [0])
        self.assertEqual(heal(98, 0, goal="relics"), [0])
        self.assertEqual(heal(12, 260, goal="relics"), [0])
        self.assertEqual(heal(None, 200), [])
        self.assertEqual(heal(15, 200, afflictions=["Haemorrhage"]), [])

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
