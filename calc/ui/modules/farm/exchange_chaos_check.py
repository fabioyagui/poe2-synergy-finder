"""Local regression checks, no game, screenshots or network required."""
import unittest
from exchange_chaos import CHAOS, DIV, EX, chaos_rate, normalized, quote, checklist_start, CHECKLIST_LIMIT, storage_side, markets, record, HISTORY_LIMIT, flip_markets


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

    def test_two_markets_never_fill_each_other(self):
        for first in (CHAOS, DIV):
            sides = {}
            second = DIV if first == CHAOS else CHAOS
            for at, base in enumerate((first, second, first, second)):
                ratio = (95.5, 1) if base == CHAOS else (6, 1)
                _, [(_, side, point)] = self.read(base, self.rune, ratio)
                sides[storage_side(sides, side, point)] = dict(point, at=at)
                chaos, divine = markets({self.rune: sides}, .05)
                if not at:
                    self.assertEqual(self.rune in chaos, first == CHAOS)
                    self.assertEqual(self.rune in divine, first == DIV)
            self.assertEqual(len(sides), 2)
            for rate in (.04, .06):
                chaos, divine = markets({self.rune: sides}, rate)
                self.assertEqual(chaos[self.rune]["sell"]["chaos"], 95.5)
                self.assertEqual(divine[self.rune]["sell"]["div"], 6)
            missing = {"none": True, "at": 9}
            sides[storage_side(sides, "sell", missing)] = missing
            chaos, divine = markets({self.rune: sides}, .05)
            self.assertTrue(divine[self.rune]["sell"]["none"])
            self.assertEqual(chaos[self.rune]["sell"]["chaos"], 95.5)

    def test_direct_history(self):
        h = {}
        point = {"at": 1, "chaos": 95, "unit": "chaos"}
        record(h, self.orb, "sell", point)
        record(h, self.rune, "buy", point)
        record(h, self.rune, "sell", {"at": 3, "none": True})
        self.assertFalse(h)
        record(h, self.orb, "buy", point)
        record(h, self.orb, "buy", dict(point, at=2))
        record(h, self.orb, "buy:div", {"at": 4, "div": 6})
        self.assertEqual(h[self.orb], {"chaos": [[1, 95]], "div": [[4, 6]]})
        for i in range(1, 201):
            record(h, self.rune, "sell", {"at": i, "div": i})
        record(h, self.rune, "sell", {"at": 200, "div": 100})
        self.assertEqual(len(h[self.rune]["div"]), HISTORY_LIMIT)
        self.assertEqual(h[self.rune]["div"][-1], [200, 100])

    def test_legacy_and_invalid(self):
        self.assertEqual(self.read(DIV, CHAOS, (1, 20))[1], [(CHAOS, "sell", {"div": .05})])
        self.assertEqual(self.read(CHAOS, DIV, (20, 1))[1], [(CHAOS, "buy", {"div": .05})])
        self.assertEqual(self.read(CHAOS, self.rune, "?")[0], "none")
        self.assertEqual(self.read(CHAOS, CHAOS, (1, 1))[0], "other")
        self.assertEqual(self.read(self.orb, self.rune, (2, 1))[0], "other")

    def test_third_market_is_native_only(self):
        for order in ((EX, CHAOS, DIV), (DIV, EX, CHAOS), (CHAOS, DIV, EX)):
            sides, history = {}, {}
            for at, base in enumerate(order, 100):
                _, [(name, side, point)] = self.read(base, self.rune, ({CHAOS: 45, DIV: 3, EX: 850}[base], 1))
                key = storage_side(sides, side, point)
                sides[key] = dict(point, at=at)
                record(history, name, key, sides[key])
            self.assertEqual(set(history[name]), {"chaos", "div"})
            chaos, divine = markets({name: sides}, .05)
            self.assertEqual(chaos[name]["sell"]["chaos"], 45)
            self.assertEqual(divine[name]["sell"]["div"], 3)
            raw = flip_markets({name: sides})[name]
            self.assertEqual({k: v["sell"]["price"] for k, v in raw.items()}, {"ex": 850, "chaos": 45, "div": 3})
            self.assertNotIn("buy", raw["ex"])

    def test_fx_order_price_and_stock(self):
        for currency, item, unit in [(DIV, CHAOS, "div"), (DIV, EX, "div"), (CHAOS, EX, "chaos")]:
            for want, have, q, r in [(item, currency, (30, 1), (31, 1)), (currency, item, (1, 31), (1, 30))]:
                now, rival = (90, 4) if want == item else (4, 90)
                _, savings = self.read(want, have, q, {"now": [(*q, now)], "rivals": [(*r, rival)]})
                sides = {s: dict(p, at=100, bookAt=100) for n, s, p in savings if n == item}
                raw = flip_markets({item: sides})[item][unit]
                self.assertEqual(raw["buy"]["price"], 1/30)
                self.assertEqual(raw["sell"]["price"], 1/31)
                self.assertEqual(raw["buy"]["book"], [[1/30, 90]])
                self.assertEqual(raw["sell"]["book"], [[1/31, 124]])

    def test_no_mirrored_prices_or_undated_stock(self):
        for rivals in ([], None):
            _, saves = self.read(EX, self.rune, (200, 1), {"now": [(200, 1, None)], "rivals": rivals})
            sides = {s: dict(p, at=100) for n, s, p in saves}
            market = flip_markets({self.rune: sides})[self.rune]["ex"]
            self.assertEqual(market["sell"], {"at": 100, "price": 200})
            if rivals is None:
                self.assertNotIn("buy", market)
            else:
                self.assertEqual(market["buy"], {"at": 100, "price": None, "none": True})


if __name__ == "__main__":
    unittest.main()
