import tempfile
import unittest
from pathlib import Path
from unittest import mock

import mcp_server
from src.farm import service


class FarmServiceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / "farm" / "sessoes.md"
        patcher = mock.patch.object(service, "SESSIONS", self.path)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(self.tmp.cleanup)

    def _session(self, **kw):
        p = {"liga": "Conquerors", "estrategia": "Breach", "build": "RF", "duracao_min": 30, "custo": 1,
             "receita": 4, "precos": "poe.ninja 2026-11-14", "data": "2026-11-14"}
        p.update(kw)
        return service.handle("sessao", p)

    def test_session_profit_per_hour_and_file(self):
        out = self._session()
        self.assertEqual(out["lucro"], 3)
        self.assertEqual(out["lucro_h"], 6)
        text = self.path.read_text(encoding="utf-8")
        self.assertIn(service.HEADER, text)
        self.assertIn("| 2026-11-14 | Conquerors | Breach | RF | 30 min |  | 1 div | 4 div | 6.00 div/h |", text)

    def test_session_appends_to_existing_table(self):
        self._session()
        out = self._session(receita=2, duracao_min=60, notas="a|b")
        self.assertEqual(out["sessoes_da_estrategia"], 2)
        listed = service.handle("sessoes", {})
        self.assertEqual(listed["total"], 2)
        self.assertEqual(listed["por_estrategia"]["Breach (div)"], {"sessoes": 2, "lucro_h_mediana": 3.5})
        self.assertEqual(listed["sessoes"][-1]["Notas"], "a/b")

    def test_session_validation(self):
        with self.assertRaises(ValueError):
            self._session(precos="")
        with self.assertRaises(ValueError):
            self._session(duracao_min=0)
        with self.assertRaises(ValueError):
            self._session(moeda="exalt")
        self.assertFalse(self.path.exists())

    def test_unknown_action_and_required_league(self):
        with self.assertRaises(ValueError):
            service.handle("nada", {})
        with self.assertRaises(ValueError):
            service.handle("janelas", {})
        with mock.patch.object(service.detector, "leagues", return_value=[]), self.assertRaises(ValueError):
            service.handle("recorrentes", {"ligas": []})

    def test_leagues_default_to_all_on_poe_ninja(self):
        with mock.patch.object(service.detector, "leagues", return_value=["A", "B"]),                 mock.patch.object(service.detector, "recurring", return_value=[]) as rec:
            out = service.handle("recorrentes", {})
        self.assertEqual(out["ligas"], ["A", "B"])
        rec.assert_called_once_with(["A", "B"], min_leagues=2)

    def test_session_accepts_exalted(self):
        out = self._session(moeda="ex", custo=10, receita=70)
        self.assertEqual((out["moeda"], out["lucro_h"]), ("ex", 120))

    def test_janelas_trims_output(self):
        rows = [{"item": f"i{n}", "tipo": "Fragments"} for n in range(40)]
        fake = {"liga": "L", "por_tipo": {f"t{n}": {} for n in range(15)}, "itens": rows}
        with mock.patch.object(service.detector, "history", return_value={}), \
                mock.patch.object(service.detector, "windows", return_value=fake):
            out = service.handle("janelas", {"liga": "L", "limite": 5})
        self.assertEqual(out["total"], 40)
        self.assertEqual(len(out["itens"]), 5)
        self.assertEqual(len(out["por_tipo"]), 10)

    def test_session_ranking_by_median_and_currency(self):
        self._session()                                   # Breach 6 div/h
        self._session(estrategia="Abyss", receita=7)      # Abyss 12 div/h
        self._session(estrategia="Abyss", receita=3)      # Abyss 4 div/h
        self._session(estrategia="Heist", moeda="chaos", custo=10, receita=310)
        rank = service.handle("sessoes", {})["ranking"]
        self.assertEqual([(r["estrategia"], r["moeda"]) for r in rank], [("Heist", "chaos"), ("Abyss", "div"), ("Breach", "div")])
        abyss = rank[1]
        self.assertEqual((abyss["lucro_h_mediana"], abyss["min"], abyss["max"], abyss["sessoes"]), (8.0, 4.0, 12.0, 2))
        self.assertEqual(rank[2]["amostra"], "uma sessão: amostra")

    def test_output_ranking_joins_signals(self):
        hist = {"L1": "a", "L2": "b"}
        win = {"a": [{"item": "X", "tipo": "Fragments", "pico_div": 2.0, "dia_metade": 4}], "b": []}
        app = {"a": [{"item": "X", "tipo": "Fragments", "x_div_d14": 2.0}, {"item": "Y", "tipo": "Ritual", "x_div_d14": 1.1}],
               "b": [{"item": "Y", "tipo": "Ritual", "x_div_d14": 1.5}]}
        spk = {"a": [], "b": [{"item": "Z", "tipo": "Breach"}, {"item": "X", "tipo": "Fragments"}]}
        with mock.patch.object(service.detector, "history", side_effect=lambda lg: hist[lg]),                 mock.patch.object(service.detector, "windows", side_effect=lambda d: {"itens": win[d]}),                 mock.patch.object(service.detector, "appreciation", side_effect=lambda d: app[d]),                 mock.patch.object(service.detector, "spikes", side_effect=lambda d: spk[d]):
            out = service.handle("ranking_saidas", {"ligas": ["L1", "L2"]})
        rows = {r["item"]: r for r in out["itens"]}
        self.assertEqual(out["itens"][0]["item"], "X")
        self.assertEqual((rows["X"]["ligas_com_sinal"], rows["X"]["sinais"]), (2, 3))
        self.assertEqual((rows["Y"]["valorizou"], rows["Y"]["ligas_com_sinal"]), (1, 1))  # 1,1× não conta
        self.assertEqual(rows["Z"]["alta"], 1)  # item só com alta entra

    def test_mcp_tool_posts_to_farm_route(self):
        with mock.patch.object(mcp_server, "post", return_value={"ok": 1}) as post:
            self.assertEqual(mcp_server.tool_farm({"action": "ligas"}), {"ok": 1})
        post.assert_called_once_with("/api/farm/ligas", {})
        with self.assertRaises(mcp_server.FinderError):
            mcp_server.tool_farm({"action": "x"})
        self.assertIn("farm", mcp_server.TOOLS)


if __name__ == "__main__":
    unittest.main()
