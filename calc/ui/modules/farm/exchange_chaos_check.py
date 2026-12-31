"""Local regression checks, no game, screenshots or network required."""
import unittest
from exchange_chaos import CHAOS, DIV, chaos_rate, normalized, quote, checklist_start, CHECKLIST_LIMIT


class Stable:
    def see(self, *_):
        return True


class ChaosQuotes(unittest.TestCase):
    rune = "Perfect Adept Rune"
    orb = "Orb of Extraction"

    def read(self, want, have, ratio, offers=None):
        got = dict(want=want, have=have, ratio=ratio, offers=offers)
        return quote(got, Stable(), 100, {self.rune: 2.57}, 1 / 18.2, 2.5)

    def test_checklist(self):
        self.assertEqual(CHECKLIST_LIMIT, 32)
        self.assertEqual(checklist_start(4000, None, 3600), 4000)
        self.assertEqual(checklist_start(4000, 3500, 3600), 3500)
        self.assertEqual(checklist_start(4000, 200, 3600), 400)
        for bad in (True, "1", -1, 4001):
            with self.assertRaises(ValueError):
                checklist_start(4000, bad, 3600)

    def test_four_sets(self):
        _, [(rune, side, sale)] = self.read(CHAOS, self.rune, (70, 2))
        _, [(orb, action, cost)] = self.read(self.orb, CHAOS, (5, 273))
        self.assertEqual((rune, side, orb, action), (self.rune, "sell", self.orb, "buy"))
        self.assertAlmostEqual(4 * (2 * sale["chaos"] - cost["chaos"] - 18.2), -11.2)

    def test_book_in_both_directions(self):
        offers = {"now": [(35, 1, 70)], "rivals": [(36, 1, 4)]}
        _, [(_, _, bid), (_, _, ask)] = self.read(CHAOS, self.rune, (35, 1), offers)
        self.assertEqual(bid["book"], [[35, 2]])
        self.assertEqual(ask["book"], [[36, 4]])
        offers = {"now": [(1, 36, 4)], "rivals": [(1, 35, 70)]}
        _, [(_, _, a), (_, _, b)] = self.read(self.rune, CHAOS, (1, 36), offers)
        self.assertEqual((bid, ask), (b, a))

    def test_fx_does_not_change_price_or_stock(self):
        item = {"sell": {"chaos": 35, "unit": "chaos", "book": [[35, 3]], "at": 2},
                "buy": {"div": 9, "at": 1}}
        for fx in (.04, .06):
            result = normalized({self.rune: item}, fx)[self.rune]
            self.assertNotIn("buy", result)
            self.assertEqual(result["sell"]["book"], [[35 * fx, 3]])
        self.assertEqual(item["sell"]["book"], [[35, 3]])
        self.assertEqual(chaos_rate({}, {CHAOS: .05}), .05)
        self.assertEqual(chaos_rate({CHAOS: {"sell": {"div": .06, "at": 2}}}, {CHAOS: .05}), .06)

    def test_legacy_and_invalid(self):
        self.assertEqual(self.read(DIV, CHAOS, (1, 20))[1], [(CHAOS, "sell", {"div": .05})])
        self.assertEqual(self.read(CHAOS, DIV, (20, 1))[1], [(CHAOS, "buy", {"div": .05})])
        self.assertEqual(self.read(CHAOS, self.rune, "?")[0], "none")
        self.assertEqual(self.read(CHAOS, CHAOS, (1, 1))[0], "other")
        self.assertEqual(self.read("Exalted Orb", self.rune, (2, 1))[0], "other")


if __name__ == "__main__":
    unittest.main()
