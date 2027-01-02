"""Offline English room-card OCR checks, including wrapped and fragmented text."""
import unittest

from .sekhemas_read import parse


def card(*lines, x=500):
    return [("GAUNTLET TRIAL", x-70, 100, 140, 18)] + [
        (text, x-len(text)*4, 150+i*21, len(text)*8, 18)
        for i, text in enumerate(lines)]


def read(*lines):
    row, = parse(card(*lines), 1000, 1000)
    return row["reward"], row["affliction"]


class Tooltip(unittest.TestCase):
    def test_caches_are_not_keys(self):
        for key, name in (("Bronze", "Bronze Cache"), ("Silver", "Silver Cache"), ("Gold", "Golden Cache")):
            first = f"Awards a {key} Cache."
            end = f"Requires a {key} Key to Open"
            self.assertEqual(read(first+" "+end), (name, ""))
            self.assertEqual(read(first, end), (name, ""))
            self.assertEqual(read(first+" Requires a", key+" Key to Open",
                                  "Afflicts you with Iron Manacles on Entry"), (name, "Iron Manacles"))
            self.assertEqual(read("Awards "+key+" Key"), (key+" Key", ""))

    def test_wrapped_shrines(self):
        for name, phrase in (
            ("Ahkeli", "that greatly restores Honour and burdens you with an Affliction"),
            ("Orbala", "that restores Honour and grants you a Boon"),
            ("Galai", "that bestows the fickle Blessings of the Wind"),
            ("Halani", "to restore Honour and gain Sacred Water"),
            ("Tabana", "to restore Honour"),
        ):
            expected = "Honour "+name
            self.assertEqual(read("Honour "+name), (expected, ""))
            self.assertEqual(read("Awards a Shrine to "+name), (expected, ""))
            words = ("Awards a Shrine "+phrase).split()
            for i in range(1, len(words)):
                halves = (" ".join(words[:i]), " ".join(words[i:]))
                with self.subTest(name=name, split=i):
                    self.assertEqual(read(*halves), (expected, ""))
                    self.assertEqual(read(*halves, "Afflicts you with Red Smoke on Entry"), (expected, "Red Smoke"))

    def test_wrapped_rewards_and_afflictions(self):
        self.assertEqual(read("Awards a Large Sacred", "Water Fountain", "Afflicts you with Iron",
                              "Manacles on Entry"), ("Large Sacred Water Fountain", "Iron Manacles"))
        self.assertEqual(read("Awards a Pledge which can be accepted", "to change the Trial’s Parameters"),
                         ("Pledge to Kochai", ""))
        self.assertEqual(read("Awards Gol", "d Key", "Afflicts you with", "Purple Smoke", "on Entry"),
                         ("Gold Key", "Purple Smoke"))

    def test_adjacent_cards_keep_separate_penalties(self):
        a = card("Awards Gold Key", "Afflicts you with Red Smoke on Entry", x=350)
        b = card("Awards Silver Key", "Afflicts you with Purple Smoke on Entry", x=650)
        rows = parse((a+b)[::-1], 1000, 1000)
        self.assertEqual([r["affliction"] for r in rows], ["Red Smoke", "Purple Smoke"])

    def test_same_line_fragments(self):
        rows = [("GAUNTLET", 430, 100, 78, 20), ("TRIAL", 516, 101, 54, 18),
                ("Awards a", 392, 150, 74, 18), ("Silver Cache.", 476, 151, 132, 18),
                ("Requires a Silver Key to Open", 380, 171, 240, 18)]
        row, = parse(rows[::-1], 1000, 1000)
        self.assertEqual((row["room"], row["reward"], row["affliction"]), ("Gauntlet Trial", "Silver Cache", ""))
        self.assertAlmostEqual(row["_center"][0], .5)
        self.assertAlmostEqual(row["_end"], .18)

    def test_uncertain_penalties_stay_unknown(self):
        for suspect in ("on Entry", "random letters", "?", "Afflicts you with ???? on Entry",
                        "Afflicts you with Some Smoke on Entry"):
            self.assertEqual(read("Awards a Gold Cache.", "Requires a Gold Key to Open", suspect),
                             ("Golden Cache", "?"))
        self.assertEqual(read("Awards a Shrine that greatly restores Honour", "and burdens you with an Affliction",
                              "Afflicts you with unknown on Entry"), ("Honour Ahkeli", "?"))
        self.assertEqual(read("Awards Bronze Key", "50% less Sacred Water found"), ("Bronze Key", "Low Rivers"))
