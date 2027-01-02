"""Offline checks for reward plaques and limited key budgets."""

import os
import unittest
from pathlib import Path

import cv2
import numpy as np

from .sekhemas_chests import is_paused, rank_chests, read_chests


def _rows(*names):
    return [dict(name=name) for name in names]


class ChestPriority(unittest.TestCase):
    def test_duplicate_plaque_does_not_reserve_two_keys(self):
        items = [dict(name="Silver Royal Cache",pos=p) for p in
                 ([.70337,.29024], [.72523,.2923], [.70337,.33024], [.41,.29])]
        rows = rank_chests(items, dict(silver=3, floor=2))
        self.assertEqual(len(rows), 3)
        self.assertTrue(all(r["open"] for r in rows))

    def test_budget_per_key_and_live_names(self):
        chests = _rows("Bronze Boots Cache", "Bronze Small Relic Cache",
                       "Silver Shield Cache", "Silver Arcanist’s Cache")
        rows = rank_chests(chests, dict(bronze=1, silver=1))
        self.assertEqual([r["name"] for r in rows if r["open"]],
                         ["Silver Arcanist's Cache", "Bronze Small Relic Cache"])
        self.assertEqual([r["rank"] for r in rows], [1, 2, 3, 4])
        self.assertEqual(rows[0]["key"], "silver")
        self.assertIn("Relíquias", rows[1]["reason"])
        updated = rank_chests(rows, dict(bronze=2, silver=0, floor=4), "en")
        self.assertEqual([r["key"] for r in updated if r["open"]], ["bronze"]*2)
        self.assertIn("Missing key", updated[-1]["reason"])
        self.assertTrue(rows[0]["open"])
        self.assertNotIn("open", chests[0])

    def test_early_equipment_and_coins(self):
        chests = _rows("Bronze Boots Cache", "Silver Shield Cache", "Gold Hoarder's Cache")
        counts = dict(gold=3, silver=2, bronze=1)
        for floor in (1, 2, 3):
            for row in rank_chests(chests, dict(counts, floor=floor)):
                self.assertFalse(row["open"])
                self.assertIn("Guarde", row["reason"])
        self.assertTrue(all(r["open"] for r in rank_chests(chests, dict(counts, floor=4))))

    def test_rewards_then_quality(self):
        order = ["Gold Spectrum Cache", "Gold Time-Lost Cache", "Prime Gold Royal Cache",
                 "Superior Gold Royal Cache", "Gold Royal Cache", "Gold Arcanist's Cache",
                 "Gold Relic Cache", "Gold Mysterious Cache", "Gold Weapon Cache",
                 "Gold Hoarder's Cache"]
        rows = rank_chests(_rows(*reversed(order)), dict(gold=4, floor=4))
        self.assertEqual([r["name"] for r in rows], order)
        self.assertEqual([r["name"] for r in rows if r["open"]], order[:4])
        self.assertIn("Ouro", rows[-1]["reason"])

    def test_missing_or_unreliable_counts_never_recommend(self):
        for count in (None, False, True, 0, -1, "3"):
            rows = rank_chests(_rows("Gold Spectrum Cache", "Silver Royal Cache"),
                               dict(gold=count, floor=4))
            self.assertEqual(len(rows), 2)
            self.assertFalse(any(r["open"] for r in rows))

    def test_keep_one_gold_before_final_reward_room(self):
        chests = _rows("Gold Royal Cache", "Gold Weapon Cache")
        for floor in (None, 1, 2, 3):
            rows = rank_chests(chests, dict(gold=2, floor=floor))
            self.assertEqual([r["open"] for r in rows], [True, False])
            self.assertIn("Zarokh", rows[1]["reason"])
        self.assertFalse(rank_chests(chests[:1], dict(gold=1, floor=4))[0]["open"])
        self.assertTrue(rank_chests(chests[:1], dict(gold=1, afterZarokh=True))[0]["open"])
        self.assertTrue(rank_chests(chests, dict(gold=1, floor=4))[0]["open"])


class ChestReading(unittest.TestCase):
    def setUp(self):
        self.frame = np.full((720, 1280, 3), 40, np.uint8)
        for y in (100, 200):
            for x in (200, 370):
                cv2.circle(self.frame, (x, y), 6, (12, 12, 12), -1)
            self.frame[y-4:y+1, 216:355:2, 2] = 190

    def test_no_ocr_without_plaques(self):
        self.assertIsNone(read_chests(np.zeros_like(self.frame), self.fail, {}))
        self.assertIsNone(read_chests(None, self.fail, {}))

    def test_require_complete_known_name(self):
        for text in ("Gold Cache", "Silver Spectrum Cache", "Silver Royal",
                     "Gold Royal Cache opened", "Royal Cache"):
            self.assertIsNone(read_chests(self.frame, lambda _: [(text, 5, 10, 150, 39)], {}))

    def test_preserve_identical_chests_at_different_positions(self):
        def ocr(sheet):
            self.assertEqual(sheet.shape[0], 152)
            return [("Cache", 200, 20, 100, 40), ("BRONZE BOOTS", 10, 20, 185, 40),
                    ("Bronze Boots Cache", 10, 93, 290, 40)]

        result = read_chests(self.frame, ocr, dict(bronze=1, floor=4))
        self.assertEqual(result["kind"], "chests")
        first, second = result["chests"]
        self.assertEqual(first["name"], second["name"])
        self.assertTrue(first["open"])
        self.assertFalse(second["open"])
        self.assertLess(first["pos"][1], second["pos"][1])
        x, y, w, h = first["rect"]
        self.assertAlmostEqual(x + w/2, 285/1280, 4)
        self.assertAlmostEqual(y + h/2, 100/720, 4)

    def test_pause_menu_position_and_names(self):
        self.assertFalse(is_paused(self.frame, self.fail))
        lines = [("PAUSED", 240, 14, 100, 50), ("GAME", 130, 14, 95, 50),
                 ("Resume Game", 135, 105, 210, 35)]
        for y, text in ((.21, "Game Paused"), (.247, "Resume Game")):
            cv2.putText(self.frame, text, (574, round(720*y)+5),
                        cv2.FONT_HERSHEY_SIMPLEX, .56, (180, 190, 225), 2)
        self.assertTrue(is_paused(self.frame, lambda _: lines))
        self.assertFalse(is_paused(self.frame, lambda _: lines[:2]))
        self.assertFalse(is_paused(self.frame, lambda _: lines[::-1][:1]))
        self.assertFalse(is_paused(np.roll(self.frame, 200, axis=1), self.fail))

    @unittest.skipUnless(os.name == "nt" and os.getenv("SEKHEMAS_CHEST_IMAGES"),
                         "Optional English screenshots with Windows OCR")
    def test_windows_ocr(self):
        from .sekhemas_windows import ocr

        root = Path(os.environ["SEKHEMAS_CHEST_IMAGES"])
        for filename, expected, count in (("19.jpg", "Gold Royal Cache", 8),
                                          ("spectrum.jpg", "Gold Spectrum Cache", 1)):
            image = cv2.imread(str(root / filename))
            result = read_chests(image, ocr, dict(floor=4, gold=1))
            self.assertEqual(result["chests"][0]["name"], expected)
            self.assertEqual(len(result["chests"]), count)


if __name__ == "__main__":
    unittest.main()
