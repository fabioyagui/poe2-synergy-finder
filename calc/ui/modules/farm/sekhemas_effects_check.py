"""From calc/ui run python -B -m unittest modules.farm.sekhemas_effects_check."""
import unittest

from .sekhemas_effects import read_effects


def panel(*labels, x=240, y=300):
    return [(s, x, y + 25*i, len(s)*8, 16) for i, s in enumerate(labels)]


class Effects(unittest.TestCase):
    def test_relic_quantity_with_sign_and_wrapping(self):
        for lines in (["+234% increased quantity of Relics dropped by Monsters"],
                      ["+ 234 %", "increased quantity of Relics", "dropped by Monsters"],
                      ["+234 %increased quan tity of", "Relics droppedby Monsters"]):
            found = read_effects(panel("Relic Effects", *lines), 1600, 900)
            self.assertEqual(found, {"relicEffects": ["+234% increased quantity of Relics dropped by Monsters"]})
        for lines in (["+2?4% increased quantity of Relics dropped by Monsters"],
                      ["+234% increased quantity of Relics", "Merchant", "dropped by Monsters"],
                      ["+234% increased quantity of Relics"]):
            self.assertEqual(read_effects(panel("Relic Effects", *lines), 1600, 900), {})
        apart = panel("Relic Effects", "+234 %") + panel("increased quantity of Relics",
                                                           "dropped by Monsters", y=380)
        self.assertEqual(read_effects(apart, 1600, 900), {})

    def test_relic_summary_keeps_only_complete_stats(self):
        lines = panel("RELIC EFFECTS:", "+74% to Honour Resistance", "x% increased maximum Honour",
                      "The Merchant has 3 additional Choices", "26% increased quantity of Relics",
                      "dropped by Monsters", "Contains Merchant", "Life 110/110")
        lines += panel("Cannot have Boons", x=1010, y=350)
        lines += panel("Maximum Honour is 1", y=700)
        self.assertEqual(read_effects(lines[::-1], 1600, 900), {"relicEffects": [
            "+74% to Honour Resistance", "The Merchant has 3 additional Choices",
            "26% increased quantity of Relics dropped by Monsters"]})

    def test_active_sections_and_pledge_boundary(self):
        lines = panel("Active Major Boons", "Sacred Mirror", "Active Minor Boons",
                      "ORNATE DAGGER", "Ornate Dagger", "Purple Smoke", "Active Minor Afflictions",
                      "Purple Smoke", "Active Major Afflictions", "Orb of Negation",
                      "Active Pledges", "Golden Smoke")
        self.assertEqual(read_effects(lines, 1600, 900),
                         dict(boons=["Sacred Mirror", "Ornate Dagger"],
                              afflictions=["Purple Smoke", "Orb of Negation"]))

    def test_room_and_merchant_are_not_active(self):
        room = panel("Ritual Trial", "Awards Bronze Key", "Afflicts you with Red Smoke on Entry",
                     "Room types are unknown on the Trial Map")
        merchant = panel("MERCHANT", "Restore 289 Honour", "Boon: Mirror of Fortune",
                         "Major Boon", "Sacred Mirror", "68% increased maximum Honour")
        for lines in ([], room, merchant, panel("Active Minor Afflictions") + room,
                      panel("Active Major Boons", "Boon: Sacred Mirror"),
                      panel("Minor Affliction", "Spiked Shell", "Minor Boon", "Hare Foot")):
            self.assertEqual(read_effects(lines, 1600, 900), {})

    def test_centered_text_and_no_missing_key_resets(self):
        lines = [("Relic Effects:", 1120, 800, 200, 30),
                 ("Restore 72 Honour on room completion", 875, 850, 690, 32)]
        self.assertEqual(read_effects(lines, 3440, 1440),
                         {"relicEffects": ["Restore 72 Honour on room completion"]})
        self.assertEqual(read_effects(lines[:1], 3440, 1440), {})

    def test_ocr_fragments_are_read_left_to_right(self):
        lines = [("Effects:", 200, 300, 75, 18), ("Relic", 120, 301, 65, 18),
                 ("to Honour Resistance", 198, 330, 220, 18), ("+55 %", 120, 332, 61, 15),
                 ("Ritual Trial", 800, 329, 140, 18)]
        self.assertEqual(read_effects(lines, 1600, 900),
                         {"relicEffects": ["+55% to Honour Resistance"]})
