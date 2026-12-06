import json
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

from src.farm import detector

START = date(2026, 9, 5)


def _hist(prices: dict[int, float], vol: float = 100.0) -> list[dict]:
    """Histórico do par divine como o poe.ninja devolve: mais novo primeiro."""
    return [{"timestamp": (START + timedelta(days=d)).isoformat() + "T00:00:00Z", "rate": v, "volumePrimaryValue": vol}
            for d, v in sorted(prices.items(), reverse=True)]


def _frag(d):  # caro no começo e cai: 4 div até o dia 2, 1 até o 29, 0,5 depois
    return 4.0 if d <= 2 else (1.0 if d < 30 else 0.5)


SERIES = {
    "shiny-fragment": {d: _frag(d) for d in range(61)},
    "flat-omen": {d: 1.0 for d in range(61)},
    "late-omen": {d: (0.1 if d < 10 else 0.3) for d in range(3, 61)},  # alta no dia 10, começa no dia 3
}
OVERVIEW = {
    "Fragments": {"items": [{"id": "sf", "name": "Shiny Fragment", "detailsId": "shiny-fragment"},
                            {"id": "nolines", "name": "Sem Linha", "detailsId": "sem-linha"}],
                  "lines": [{"id": "sf", "primaryValue": 0.5, "volumePrimaryValue": 30}],
                  "core": {"rates": {"exalted": 500.0}}},
    "Ritual": {"items": [{"id": "fo", "name": "Flat Omen", "detailsId": "flat-omen"},
                         {"id": "lo", "name": "Late Omen", "detailsId": "late-omen"}],
               "lines": [{"id": "fo", "primaryValue": 1.0, "volumePrimaryValue": 10},
                         {"id": "lo", "primaryValue": 0.3, "volumePrimaryValue": 5}]},
}


def fake_fetch(url: str):
    from urllib.parse import parse_qs, urlparse
    q = {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}
    if "/overview" in url:
        if q["type"] not in OVERVIEW:
            raise OSError("sem tipo")
        return OVERVIEW[q["type"]]
    return {"pairs": [{"id": "exalted", "history": []}, {"id": "divine", "history": _hist(SERIES[q["id"]])}]}


class FarmDetectorTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        for name, value in (("HIST_DIR", Path(self.tmp.name) / "h"), ("SNAP_DIR", Path(self.tmp.name) / "s")):
            p = mock.patch.object(detector, name, value)
            p.start()
            self.addCleanup(p.stop)
        self.data = detector.history("FR", types=("Fragments", "Ritual", "Vazio"), fetch=fake_fetch, sleep=lambda s: 0)

    def test_history_from_exchange_details(self):
        self.assertEqual(self.data["start"], "2026-09-05")
        self.assertEqual(set(self.data["items"]), {"Shiny Fragment", "Flat Omen", "Late Omen"})  # sem linha = fora
        frag = self.data["items"]["Shiny Fragment"]
        self.assertEqual((frag["type"], frag["div"][0], frag["div"][40], frag["vol"][0]), ("Fragments", 4.0, 0.5, 100.0))
        self.assertEqual(min(self.data["items"]["Late Omen"]["div"]), 3)  # dia contado do início da liga

    def test_history_cache_is_reused(self):
        again = detector.history("FR", fetch=lambda url: (_ for _ in ()).throw(AssertionError("baixou de novo")))
        self.assertEqual(again["items"]["Shiny Fragment"]["div"][0], 4.0)

    def test_partial_cache_resumes(self):
        cache = detector._cache_path("P")
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps({"format": detector.HIST_FORMAT, "complete": False,
                                     "raw": {"Flat Omen": {"type": "Ritual", "dias": {"2026-09-05": [2.0, 1]}}}}),
                         encoding="utf-8")
        data = detector.history("P", types=("Ritual",), fetch=fake_fetch, sleep=lambda s: 0)
        self.assertEqual(data["items"]["Flat Omen"]["div"], {0: 2.0})  # não pediu de novo
        self.assertIn("Late Omen", data["items"])

    def test_window(self):
        w = detector.item_window(self.data["items"]["Shiny Fragment"]["div"])
        self.assertEqual((w["pico_div"], w["dia_pico"], w["patamar_div"], w["razao"], w["dia_metade"]),
                         (4.0, 0, 0.5, 8.0, 3))
        out = detector.windows(self.data)
        self.assertEqual([r["item"] for r in out["itens"]], ["Shiny Fragment"])
        self.assertEqual(out["itens"][0]["volume_inicio"], 100)

    def test_appreciation_and_spikes(self):
        rows = {r["item"]: r for r in detector.appreciation(self.data)}
        self.assertEqual(rows["Flat Omen"]["x_div_d14"], 1.0)
        self.assertEqual(rows["Shiny Fragment"]["x_div_d14"], 0.25)
        self.assertNotIn("Late Omen", rows)  # sem preço nos dias 1-2
        spikes = {r["item"]: r for r in detector.spikes(self.data, min_div=0.05)}
        self.assertEqual(spikes["Late Omen"]["dia"], 10)
        self.assertEqual(spikes["Late Omen"]["data"], "2026-09-15")

    def test_snapshot_and_signals(self):
        first = dict(OVERVIEW)
        detector.snapshot("Live", types=("Fragments", "Ritual"), fetch=fake_fetch)
        snaps = detector.load_snapshots("Live")
        self.assertEqual(snaps[0]["itens"]["Shiny Fragment"], ["Fragments", 0.5, 30.0])
        later = json.loads(json.dumps(snaps[0]))
        later["hora"] = "2026-09-08T1200Z"
        later["itens"]["Shiny Fragment"] = ["Fragments", 0.6, 60.0]  # preço firme e volume subindo
        later["itens"]["Flat Omen"] = ["Ritual", 0.5, 20.0]           # caiu 50%
        snaps[0]["hora"] = "2026-09-06T1200Z"
        out = detector.signals("Live", "2026-09-05", base={"Shiny Fragment": {3: 0.3}}, snaps=[snaps[0], later])
        rows = {r["item"]: r for r in out["itens"]}
        self.assertEqual(out["dia_de_liga"], 3)
        self.assertTrue(rows["Shiny Fragment"]["sinal"])
        self.assertEqual(rows["Shiny Fragment"]["x_historico"], 2.0)
        self.assertFalse(rows["Flat Omen"]["sinal"])
        self.assertEqual(first, OVERVIEW)

    def test_single_snapshot_never_signals(self):
        detector.snapshot("One", types=("Fragments",), fetch=fake_fetch)
        out = detector.signals("One", "2026-09-05")
        self.assertIn("aviso", out)
        self.assertFalse(any(r["sinal"] for r in out["itens"]))

    def test_leagues_drop_permanent_and_hc(self):
        state = {"economyLeagues": [{"name": "Forbidden Rites"}, {"name": "Runes of Aldur"},
                                    {"name": "HC Forbidden Rites"}, {"name": "Standard"}, {"name": "Hardcore"}],
                 "oldEconomyLeagues": []}
        self.assertEqual(detector.leagues(state), ["Forbidden Rites", "Runes of Aldur"])
        self.assertEqual(detector.current_league(state), "Forbidden Rites")
        with self.assertRaises(ValueError):
            detector.current_league({"economyLeagues": [{"name": "Standard"}]})


if __name__ == "__main__":
    unittest.main()
