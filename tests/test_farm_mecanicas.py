import json
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from src.farm import datc64, gamedata, mecanicas, service

CSD = '''include "Data/StatDescriptions/map_stat_descriptions.csd"

description
\t1 map_rare_chest_amount_+%
\t2
\t\t1|# "{0}% increased number of Rare Chests"
\t\t#|-1 "{0}% reduced number of Rare Chests" negate 1
\tlang "Portuguese"
\t1
\t\t# "Quantidade de [Rarity||raros] baús aumentada em {0}%"

description
\t2 map_a map_b
\t1
\t\t# # "[PowerfulMapBoss|Powerful Map Bosses] get {0:+d} and {1}"
'''

ATLAS = {
    "regra_mestres": gamedata.MASTER_RULE,
    "mestres": [{"id": "Jado", "passivas": [
        {"id": "J1", "fileira": 1, "nome": "Um", "stats": {"map_strongbox_x": 1}, "texto": ["Strongboxes are big"]},
        {"id": "J2", "fileira": 1, "nome": "Dois", "stats": {"map_breach_y": 1}, "texto": ["Breach"]},
        {"id": "J3", "fileira": 2, "nome": "Três", "stats": {"map_z": 1}, "texto": ["Map Bosses drop more"]},
    ]}],
}


class CsdTests(unittest.TestCase):
    def test_describe_picks_variant_language_and_handlers(self):
        d = gamedata.parse_csd(CSD)
        self.assertEqual(gamedata.describe({"map_rare_chest_amount_+%": 100}, d, None),
                         ["100% increased number of Rare Chests"])
        self.assertEqual(gamedata.describe({"map_rare_chest_amount_+%": -20}, d, None),
                         ["20% reduced number of Rare Chests"])
        # Markup do jogo com barra dupla vira só o texto mostrado.
        self.assertEqual(gamedata.describe({"map_rare_chest_amount_+%": 50}, d, "Portuguese"),
                         ["Quantidade de raros baús aumentada em 50%"])

    def test_multi_stat_block_and_format(self):
        d = gamedata.parse_csd(CSD)
        self.assertEqual(gamedata.describe({"map_a": 3, "map_b": 4}, d, None),
                         ["Powerful Map Bosses get +3 and 4"])
        self.assertEqual(gamedata.describe({"sem_texto": 1}, d, None), ["sem_texto = 1"])

    def test_match_conditions(self):
        self.assertTrue(gamedata._match("#", -5))
        self.assertTrue(gamedata._match("1|#", 3))
        self.assertFalse(gamedata._match("#|-1", 0))
        self.assertTrue(gamedata._match("!0", 2))
        self.assertFalse(gamedata._match("2", 3))

    def test_dds_path_and_art_key(self):
        self.assertEqual(gamedata.dds_path("Art/2DArt/UIImages/InGame/AtlasScreen/KeystonesUI/Master1Normal"),
                         "art/textures/interface/2d/2dart/uiimages/ingame/atlasscreen/keystonesui/master1normal.dds")
        self.assertEqual(gamedata.dds_path("Art/2DArt/SkillIcons/passives/AtlasMasters/JadoKeystone1.dds"),
                         "art/2dart/skillicons/passives/atlasmasters/jadokeystone1.dds")
        self.assertEqual(gamedata.art_key("Art/X/Master1Normal"), "master1normal")
        self.assertIsNone(gamedata.art_file("../etc"))


class DatTests(unittest.TestCase):
    def test_reads_rows_strings_keys_and_lists(self):
        cols = [{"name": "Id", "type": "String", "list": False, "refTo": ""},
                {"name": "Ref", "type": "Key", "list": False, "refTo": "X"},
                {"name": "Vals", "type": "Int", "list": True, "refTo": ""},
                {"name": "Row", "type": "Int", "list": False, "refTo": ""}]
        var = bytearray(b"\xbb" * 8)
        s_off = len(var); var += "Abc".encode("utf-16-le") + b"\0\0\0\0"
        l_off = len(var); var += struct.pack("<ii", 7, 9)
        row = struct.pack("<Q", s_off) + struct.pack("<QQ", 5, 0) + struct.pack("<QQ", 2, l_off) + struct.pack("<i", 3)
        null_row = struct.pack("<Q", s_off) + struct.pack("<QQ", datc64.NULL_KEY, 0) + struct.pack("<QQ", 0, l_off) \
            + struct.pack("<i", 4)
        raw = struct.pack("<I", 2) + row + null_row + bytes(var)
        d = datc64.Dat(raw, cols)
        self.assertEqual(d.row_size, d.spec_size)
        self.assertEqual(d.row(0), {"Id": "Abc", "Ref": 5, "Vals": [7, 9], "Row": 3})
        self.assertEqual(d.row(1)["Ref"], None)
        self.assertEqual(d.row(1)["Vals"], [])

    def test_load_spec(self):
        with tempfile.TemporaryDirectory() as t:
            p = Path(t) / "spec.lua"
            p.write_text('return {\n\ttabela={\n\t\t[1]={\n\t\t\tlist=false,\n\t\t\tname="Id",\n\t\t\trefTo="",\n'
                         '\t\t\ttype="String",\n\t\t\twidth=240\n\t\t},\n\t\t[2]={\n\t\t\tlist=true,\n\t\t\tname="",\n'
                         '\t\t\trefTo="Stats",\n\t\t\ttype="Key",\n\t\t\twidth=150\n\t\t}\n\t},\n}\n', encoding="utf-8")
            spec = datc64.load_spec(str(p))
            self.assertEqual(spec["tabela"], [
                {"name": "Id", "type": "String", "refTo": "", "list": False},
                {"name": "", "type": "Key", "refTo": "Stats", "list": True}])


class MecanicasTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.patches = [mock.patch.object(mecanicas, "PRIVATE", base),
                        mock.patch.object(mecanicas, "STRATEGIES", base / "estrategias.json"),
                        mock.patch.object(mecanicas, "SURVEY", base / "estrategias.md"),
                        mock.patch.object(gamedata, "atlas", return_value=ATLAS)]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.tmp.cleanup()

    def test_catalog_ids_are_unique_and_known_patterns(self):
        ids = [m["id"] for m in mecanicas.CATALOGO]
        self.assertEqual(len(ids), len(set(ids)))
        for m in mecanicas.CATALOGO:
            self.assertIn(m["grupo"], mecanicas.GRUPOS)
            self.assertTrue(m["contar"])

    def test_master_links_by_stat_and_text(self):
        links = mecanicas.ligar_mestres(ATLAS)
        self.assertEqual([x["id"] for x in links["strongbox"]], ["J1"])
        self.assertEqual([x["id"] for x in links["breach"]], ["J2"])
        self.assertEqual([x["id"] for x in links["chefe_mapa"]], ["J3"])

    def test_validation_one_per_row(self):
        ok = {"nome": "A", "mecanicas": ["breach"], "mestre": "Jado", "passivas": ["J1", "J3"]}
        self.assertEqual(mecanicas.validar(ok, ATLAS), [])
        bad = {"nome": "", "mecanicas": ["nada"], "mestre": "Jado", "passivas": ["J1", "J2"], "estado": "x"}
        errs = " | ".join(mecanicas.validar(bad, ATLAS))
        for part in ("nome", "desconhecida", "estado", "mesma fileira"):
            self.assertIn(part, errs)
        self.assertIn("passivas sem mestre", mecanicas.validar({"nome": "A", "mecanicas": ["breach"],
                                                               "passivas": ["J1"]}, ATLAS))

    def test_save_edit_delete_and_sessions(self):
        st = mecanicas.salvar({"nome": "Breach Jado", "mecanicas": ["breach"], "mestre": "Jado", "passivas": ["J2"]})
        self.assertEqual(st["id"], "breach-jado")
        self.assertEqual(st["estado"], "ideia")
        mecanicas.salvar({**st, "estado": "medida", "build": "X"})
        rows = json.loads(mecanicas.STRATEGIES.read_text(encoding="utf-8"))["estrategias"]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["criada"], st["criada"])
        sessions = [{"Estratégia": "breach jado", "Lucro/h": "2.5 div/h"}, {"Estratégia": "Breach Jado", "Lucro/h": "3.5 div/h"}]
        out = mecanicas.estrategias(sessions)["estrategias"]
        self.assertEqual(out[0]["sessoes"], 2)
        self.assertEqual(out[0]["lucro_h"], {"div": 3.0})
        with self.assertRaises(ValueError):
            mecanicas.salvar({"nome": "Sem mecânica"})
        self.assertTrue(mecanicas.apagar("breach-jado"))
        self.assertFalse(mecanicas.apagar("breach-jado"))

    def test_slug_drops_accents_and_market_group_exists(self):
        self.assertEqual(mecanicas._slug("Atos 1-3: stash pública"), "atos-1-3-stash-publica")
        self.assertEqual({m["id"] for m in mecanicas.CATALOGO if m["grupo"] == "mercado"},
                         {"exchange_flip", "investimento", "live_search", "craft_venda"})

    def test_survey_lists_names_states_and_mechanics(self):
        mecanicas.SURVEY.write_text("# T\n## Levantamento de x\ntexto\n## Trial of Chaos\n- Estado: ideia\n"
                                    "## 200% Delirium Abyss\n- Estado: pendente de teste\n## <nome>\n- Estado: x\n",
                                    encoding="utf-8")
        rows = mecanicas.levantamento()
        self.assertEqual([(r["nome"], r["estado"], r["mecanicas"]) for r in rows],
                         [("Trial of Chaos", "ideia", ["trial_chaos"]),
                          ("200% Delirium Abyss", "pendente de teste", ["delirium", "abyss"])])

    def test_prices_from_cached_history(self):
        data = {"league": "L", "start": "2026-01-01", "items": {
            "Splinter": {"type": "Breach", "div": {0: 1.0, 1: 2.0, 3: 0.9, 40: 0.5}, "vol": {}},
            "Outro": {"type": "Delirium", "div": {0: 5.0}, "vol": {}}}}
        with mock.patch.object(mecanicas, "_history", return_value=data):
            out = mecanicas.precos(["Breach"], ["L"])
        self.assertEqual(out[0]["itens"], 1)
        self.assertEqual(out[0]["top"][0]["item"], "Splinter")
        self.assertEqual(out[0]["top"][0]["dia_metade"], 3)

    def test_service_actions_registered(self):
        for a in ("mecanicas", "estrategias", "estrategia_salvar", "estrategia_apagar", "atlas"):
            self.assertIn(a, service.ACTIONS)
        out = service.handle("estrategia_salvar", {"estrategia": {"nome": "Z", "mecanicas": ["ritual"]}})
        self.assertEqual(out["salva"]["id"], "z")
        self.assertTrue(service.handle("estrategia_apagar", {"id": "z"})["apagada"])


if __name__ == "__main__":
    unittest.main()
