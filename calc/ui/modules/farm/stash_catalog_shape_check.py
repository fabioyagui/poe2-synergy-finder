"""Provas locais da posição e da área da relíquia, sem imagens do jogador."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import numpy as np

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from modules.farm import stash_catalog_shape as shape


class FootprintCheck(unittest.TestCase):
    def setUp(self):
        self.grid = [6, 9, 30, 30, 12]
        self.frame = np.zeros((380, 380, 3), np.uint8)

    @staticmethod
    def at(x, y):
        return [6 + x*30 + 15, 9 + y*30 + 15]

    def test_bounds(self):
        for p in ([5, 60], [20, 8], [366, 100], [250, 369], None):
            self.assertIsNone(shape.footprint(self.frame, self.grid, p, "Ruby"))
        self.assertEqual(shape.footprint(None, self.grid, [6, 9], "Urn Relic"), [0, 0, 1, 1])
        self.assertEqual(shape.footprint(self.frame, self.grid, [365, 368], "Ruby"), [11, 11, 1, 1])

    def test_jewel_at_an_empty_divider(self):
        self.frame[12:36, 10:33] = 150
        self.assertEqual(shape.footprint(self.frame,self.grid,[37,24],"Ruby"), [0,0,1,1])
        self.assertEqual(shape.footprint(self.frame,self.grid,[41,24],"Ruby"), [1,0,1,1])
        self.frame[12:36, 40:63] = 125
        self.assertEqual(shape.footprint(self.frame,self.grid,[37,24],"Ruby"), [1,0,1,1])

    def test_templates(self):
        rng = np.random.default_rng(5)
        for base, (w, h) in shape.SIZES.items():
            self.frame.fill(0)
            art = rng.integers(0, 220, (30*h-6, 30*w-6), dtype=np.uint8)
            self.frame[72:72+art.shape[0], 99:99+art.shape[1]] = art[:, :, None]
            text = "Rarity: Magic\nHasty " + base + " of Insight\n--------\n7% increased Movement Speed"
            with patch.object(shape, "_templates", return_value=(art,)):
                for x in range(3, 3+w):
                    for y in range(2, 2+h):
                        self.assertEqual(shape.footprint(self.frame, self.grid, self.at(x, y), text),
                                         [3, 2, w, h], (base, x, y))

    def test_unique_relic_has_different_art(self):
        text = "Rarity: Unique\nThe Peacemaker's Draught\nAmphora Relic\n--------\nItem Level: 81"
        self.frame[58:70, 42:60] = 125
        self.frame[88:100, 50:52] = 125
        for y in [1,2,3]:
            self.assertEqual(shape.footprint(self.frame, self.grid, self.at(1,y), text), [1,1,1,3])
        self.frame[88:100] = 0
        self.assertEqual(shape.footprint(self.frame, self.grid, self.at(1,2), text), [1,2,1,1])

    @patch.object(shape, "_templates", return_value=())
    def test_missing_art_and_ambiguity(self, _):
        self.frame[45:60, 11:60] = 155
        self.assertEqual(shape.footprint(self.frame, self.grid, self.at(1, 1), "Seal Relic"),
                         [0, 1, 2, 1])
        self.frame[45:60, 60:85] = 155
        for title in ["Seal Relic", "Ruby\n--------\nSeal Relic"]:
            self.assertEqual(shape.footprint(self.frame, self.grid, self.at(1, 1), title),
                             [1, 1, 1, 1])


if __name__ == "__main__":
    unittest.main()
