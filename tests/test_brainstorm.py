import types
"""Brainstorm (src/lab/brainstorm): estados, edição do fluxo, promoção para a ancora.md e o explorador por conceito.

Tudo com catálogo e mapa falsos numa pasta temporária: não depende do banco importado nem do PoB.
"""
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from src.lab import brainstorm as bs
from src.lab import judge


class FakeEco:
    """O mínimo do EconomyMap que o brainstorm lê: records, edges e status()."""

    def __init__(self):
        self.records = [
            {"id": "skill:caltrops", "name": "Trail of Caltrops", "kind": "SKILL", "tags": ["Attack", "Projectile", "Hazard", "Duration"],
             "lines": ["Throws caltrops"]},
            {"id": "support:multishot", "name": "Multishot II", "kind": "SUPPORT", "tags": ["support", "projectile"], "lines": []},
            {"id": "unique:lorrata", "name": "Splinter of Lorrata", "kind": "UNIQUE", "tags": ["weapon"],
             "lines": ["Always Poison on Hit with this weapon"], "degrau": 4},
        ]
        self.edges = [
            {"i": 0, "resource": "maim", "verb": "PRODUCES", "text": "Maims enemies"},
            {"i": 0, "resource": "hit", "verb": "PRODUCES", "text": "genérico"},
            {"i": 2, "resource": "poison", "verb": "PRODUCES", "text": "Always Poison on Hit with this weapon"},
        ]

    def status(self):
        return {"resources_by_category": {"ailment": ["poison", "maim"], "outros": ["projectile"]}}


class FakeCatalog:
    def __init__(self):
        self.ordered = [
            {"id": "skill:caltrops", "name": "Trail of Caltrops", "kind": "SKILL", "tags": ["dexterity", "attack", "projectile", "hazard"],
             "source_id": "Metadata/Items/Gems/SkillGemTrailOfCaltrops", "color": "g", "availability": "released",
             "texts": [{"text": "Deals 10 damage"}, {"text": "Deals 20 damage"}],
             "components": [{"id": "c1", "name": "Trail of Caltrops", "types": ["Attack", "Projectile", "CannotChain"], "texts": [
                 {"path": "skills.c1.active_skill.description", "text": "Scatters [Hazard|caltrops]."},
                 {"path": "skills.c1.stat_sets[0].per_level.1.stat_text.x", "text": "6 to 9 base Physical Damage"},
                 {"path": "skills.c1.stat_sets[0].per_level.20.stat_text.x", "text": "159 to 238 base Physical Damage"},
                 {"path": "skills.c1.stat_sets[0].per_level.40.stat_text.x", "text": "900 to 1000 base Physical Damage"},
                 {"path": "skills.c1.stat_sets[0].static.stat_text.y", "text": "Maim on Hit"}]}], "links": []},
            {"id": "skill:granted", "name": "Bone Blast", "kind": "SKILL", "tags": ["spell"], "source_id": "x", "color": "b",
             "texts": [], "components": [], "links": []},
            {"id": "support:multishot", "name": "Multishot II", "kind": "SUPPORT", "tags": ["support", "projectile"],
             "texts": [{"text": "Supported Skills fire 2 additional Projectiles"}, {"text": "Supported Skills deal 20% less Damage"}],
             "components": [], "links": [
                 {"relation": "AMPLIFIES", "concept": "PROJECTILE", "label": "Projectile"},
                 {"relation": "ALLOWS_TYPE_OPERAND", "concept": "PROJECTILE", "label": "Projectile"},
                 {"relation": "EXCLUDES_TYPE_OPERAND", "concept": "PROJECTILESNUMBERMODIFIERSNOTAPPLIED",
                  "label": "ProjectilesNumberModifiersNotApplied"}]},
            {"id": "passive:a", "name": "Projectile Damage", "kind": "PASSIVE", "tags": [], "texts": [{"text": "10% increased Projectile Damage"}],
             "links": [{"relation": "MENTIONS", "concept": "PROJECTILE", "label": "Projectile"}]},
            {"id": "passive:b", "name": "Projectile Damage", "kind": "PASSIVE", "tags": [], "texts": [{"text": "10% increased Projectile Damage"}],
             "links": [{"relation": "MENTIONS", "concept": "PROJECTILE", "label": "Projectile"}]},
            {"id": "support:dnt", "name": "[DNT] Teste", "kind": "SUPPORT", "tags": ["projectile"], "texts": [], "links": []},
        ]

    def exact_name(self, name, kinds):
        return [e for e in self.ordered if e["name"] == name and e["kind"] in kinds]


class BrainstormTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        p = mock.patch.object(bs, "EXPORT_DIR", Path(self.tmp.name))
        p.start()
        self.addCleanup(p.stop)
        self.eco = FakeEco()
        self.catalog = FakeCatalog()

        def entities(ids):
            return {e["id"]: e for e in self.catalog.ordered if e["id"] in ids}

        # resource_config also consults the economy and PoB conditions.
        for patch in (mock.patch.object(bs, "_entities", side_effect=entities),
                      mock.patch("src.economy.current_map", return_value=self.eco),
                      mock.patch("src.lab.conditions.pob_conditions", return_value=[])):
            patch.start()
            self.addCleanup(patch.stop)
        bs.set_catalog_provider(lambda: self.catalog)
        self.addCleanup(bs.set_catalog_provider, None)
        bs._index_cache.clear()
        self.addCleanup(bs._index_cache.clear)
        # dados de gema e de skill do RePoE falsos: nada de rede nem de snapshot local
        bs._index_cache["gems"] = {
            "Metadata/Items/Gems/SkillGemTrailOfCaltrops": {
                "icon_dds_file": "Art/2DArt/SkillIcons/4k/Caltrops.dds", "crafting_level": 8, "crafting_types": ["Spear"],
                "recommended_supports": ["Metadata/Items/Gem/SupportGemMultishot"], "gem_type": "active"},
            "Metadata/Items/Gems/SupportGemMultishot": {"icon_dds_file": "Art/2DArt/SkillIcons/Support/4k/Multi.dds",
                                                          "base_item": {"display_name": "Multishot II"}}}
        bs._index_cache["skills"] = {"c1": {"cast_time": 0, "static": {"reservations": {"spirit": 30}},
                                            "per_level": {"1": {"costs": {"Mana": 5}}}}}

    def test_states_accept_accents_and_reject_others(self):
        self.assertEqual(bs.state_of("nao funciona"), "não funciona")
        self.assertEqual(bs.state_of("FUNCIONA"), "funciona")
        with self.assertRaises(ValueError):
            bs.state_of("ótimo")

    def test_line_rank_puts_more_before_increased_and_penalties_last(self):
        self.assertEqual(bs.line_rank("fire 2 additional Projectiles"), 0)
        self.assertEqual(bs.line_rank("20% more Damage"), 0)
        self.assertEqual(bs.line_rank("10% increased Damage"), 1)
        self.assertEqual(bs.line_rank("Maims enemies"), 2)
        self.assertEqual(bs.line_rank("20% less Damage"), 3)

    def test_create_reads_tags_and_text_resources_without_generic_ones(self):
        st = bs.create(self.eco, "Caltrops Teste", "Trail of Caltrops", keywords=["poison"])
        names = [k["nome"] for k in st["keywords"]]
        self.assertEqual(names, ["Attack", "Projectile", "Hazard", "maim", "poison"])  # Duration e hit são genéricas
        self.assertEqual(st["vetores"], [])  # sem sugerir: as opções ficam no explorador
        folder = Path(self.tmp.name) / "caltrops-teste"
        self.assertTrue((folder / "brainstorm.json").exists())
        self.assertIn('id="bsData"', (folder / "brainstorm.html").read_text(encoding="utf-8"))
        with self.assertRaises(ValueError):
            bs.create(self.eco, "Caltrops Teste", "Trail of Caltrops")  # já existe sem refazer

    def test_edit_flow_validates_keywords_and_promotes_to_anchor(self):
        bs.create(self.eco, "fluxo", "Trail of Caltrops")
        bs.edit(self.eco, "fluxo", [
            {"op": "vetor", "keyword": "Bleeding", "nome": "Crimson Assault", "criar_keyword": True, "origem": "via Lorrata"},
            {"op": "vetor", "keyword": "projectile", "nome": "Multishot II", "estado": "funciona", "motivo": "mais caltrops por rolagem"},
            {"op": "vetor", "keyword": "projectile", "nome": "Ricochet I", "estado": "nao funciona", "motivo": "CannotChain"},
        ])
        st = bs.load("fluxo")
        self.assertIn("bleeding", [k["nome"] for k in st["keywords"]])  # keyword nova em minúsculas
        self.assertEqual(bs.validated(st), [{"keyword": "Projectile", "funciona": ["Multishot II"]}])
        with self.assertRaises(ValueError):
            bs.edit(self.eco, "fluxo", [{"op": "vetor", "keyword": "projectile", "nome": "Multishot II"}])  # repetido
        with self.assertRaises(ValueError):
            bs.edit(self.eco, "fluxo", [{"op": "vetor", "keyword": "inexistente", "nome": "X"}])
        bs.edit(self.eco, "fluxo", [{"op": "defesa", "estrutura": "Evasão e ES", "porque": "os nós de projétil ficam no lado Ranger"},
                                    {"op": "remover_keyword", "nome": "BLEEDING"}])
        st = bs.load("fluxo")
        self.assertNotIn("bleeding", [k["nome"] for k in st["keywords"]])
        self.assertFalse(any(v["nome"] == "Crimson Assault" for v in st["vetores"]))

        folder = Path(self.tmp.name) / "fluxo"
        (folder / "ancora.md").write_text("# Âncora\n\nTrilha: starter\n\n## Skill\nTrail of Caltrops\n\n## Por que\nx\n\n"
                                          "## Alternativas\n- A\n- B\n\n## Evidência\ny\n\n## Vetores testados\nvelho\n",
                                          encoding="utf-8")
        out = bs.promote("fluxo")
        self.assertEqual(out["vetores"], 2)
        self.assertEqual(len(out["avisos"]), 1)  # só o núcleo sem dano nem premissa (aviso, não reprova)
        self.assertIn("premissa", out["avisos"][0])
        text = (folder / "ancora.md").read_text(encoding="utf-8")
        self.assertNotIn("velho", text)
        self.assertIn("- Multishot II (Projectile): funciona. mais caltrops por rolagem", text)
        self.assertIn("## Defesa\nEvasão e ES, porque os nós de projétil ficam no lado Ranger.", text)
        self.assertTrue(judge.check_vectors(text)["ok"])
        self.assertTrue(judge.check_defense(text)["ok"])

    def test_core_damage_and_premise_go_to_the_anchor_and_new_states(self):
        bs.create(self.eco, "premissa", "Trail of Caltrops", dano="poison do hit", premissa="tap sem timing")
        bs.edit(self.eco, "premissa", [
            {"op": "nucleo", "interacao": "caltrops", "dano": "poison do hit, lê o hit", "premissa": "1 botão"},
            {"op": "vetor", "keyword": "projectile", "nome": "Gem Studded", "estado": "enchimento", "motivo": "cor"},
            {"op": "vetor", "keyword": "projectile", "nome": "Added Fire", "estado": "atrapalha", "motivo": "quebra a interação"},
        ])
        st = bs.load("premissa")
        self.assertEqual((st["nucleo"]["dano"], st["nucleo"]["premissa"]), ("poison do hit, lê o hit", "1 botão"))
        self.assertEqual(bs.validated(st), [])  # enchimento e atrapalha não validam keyword
        out = bs.promote("premissa", trilha="starter")
        text = (Path(self.tmp.name) / "premissa" / "ancora.md").read_text(encoding="utf-8")
        self.assertIn("## Premissa\n- Dano: poison do hit, lê o hit\n- Jogabilidade: 1 botão", text)
        self.assertIn("- Added Fire (Projectile): atrapalha. quebra a interação", text)
        self.assertTrue(judge.check_premise(text)["ok"])
        self.assertTrue(judge.check_vectors(text)["ok"])
        self.assertFalse(any("premissa" in a for a in out["avisos"]))

    def test_promote_without_anchor_writes_skeleton_and_warns(self):
        bs.create(self.eco, "vazio", "Trail of Caltrops", interacao="duas auras")
        out = bs.promote("vazio", trilha="desbalanceada")
        self.assertEqual(out["arquivos"], ["ancora.md"])
        self.assertEqual(len(out["avisos"]), 3)  # menos de 2 vetores testados, sem defesa, sem dano nem premissa
        folder = Path(self.tmp.name) / "vazio"
        text = (folder / "ancora.md").read_text(encoding="utf-8")
        (folder / "ancora.md").write_text(text.replace("## Alternativas\n", "## Alternativas\n- A\n- B\n"), encoding="utf-8")
        self.assertIn("op:'promover', nome:'vazio'", judge.check_anchor(folder)["motivo"])  # o juiz aponta o brainstorm
        self.assertIn("Trilha: desbalanceada", text)
        self.assertIn("## Vetores testados", text)

    def test_explorer_joins_catalog_semantics_map_and_type_rules(self):
        idx = bs.index(self.eco)
        ms = idx.items["support:multishot"]
        self.assertEqual([r["rel"] for r in ms["regras"]], ["ACEITA", "EXCLUI"])
        self.assertNotIn("support:dnt", idx.items)
        self.assertEqual(idx.items["passive:a"]["copias"], 2)  # nós iguais viram um item com contagem
        self.assertIn("Deals 20 damage", idx.items["skill:caltrops"]["textos"])  # texto por nível: fica o último
        self.assertNotIn("Deals 10 damage", idx.items["skill:caltrops"]["textos"])
        self.assertTrue(idx.items["skill:caltrops"]["icone"].startswith("https://image.ggpk.exposed/poe2/Art/"))
        self.assertIn("CannotChain", idx.items["skill:caltrops"]["tipos"])

        out = bs.options("projectile", eco=self.eco)
        names = [o["nome"] for o in out["opcoes"]]
        self.assertEqual(names[0], "Multishot II")  # relação semântica antes de menção
        self.assertEqual(out["opcoes"][0]["texto"], "Supported Skills fire 2 additional Projectiles")
        self.assertEqual(out["por_grupo"]["SUPPORT"], 1)
        self.assertEqual(bs.options(q="always poison", eco=self.eco)["opcoes"][0]["nome"], "Splinter of Lorrata")
        self.assertEqual(bs.options("projectile", grupo="ARVORE", eco=self.eco)["total"], 1)
        with self.assertRaises(ValueError):
            bs.options(eco=self.eco)

    def test_vector_from_registry_takes_name_type_and_text(self):
        bs.create(self.eco, "reg", "Trail of Caltrops")
        bs.edit(self.eco, "reg", [{"op": "vetor", "keyword": "poison", "registro": "unique:lorrata", "criar_keyword": True}])
        v = bs.load("reg")["vetores"][0]
        self.assertEqual((v["nome"], v["tipo"], v["degrau"], v["fonte"]), ("Splinter of Lorrata", "UNIQUE", 4, "dados do PoB"))
        self.assertEqual(v["texto"], "Always Poison on Hit with this weapon")
        self.assertEqual(json.loads((Path(self.tmp.name) / "reg" / "brainstorm.json").read_text(encoding="utf-8"))["vetores"][0]["estado"],
                         "ideia")

    def test_gallery_orders_by_tier_and_marks_granted_skills(self):
        gal = bs.skill_gallery()
        self.assertEqual([g["nome"] for g in gal["skills"]], ["Trail of Caltrops", "Bone Blast"])  # concedida por último
        cal = gal["skills"][0]
        self.assertEqual((cal["tier"], cal["categorias"], cal["atributo"], cal["concedida"]), (8, ["Spear"], "DEX", False))
        self.assertNotIn("dexterity", cal["tags"])  # atributo já é filtro próprio
        self.assertEqual(cal["descricao"], "Scatters caltrops.")
        self.assertTrue(gal["skills"][1]["concedida"])
        self.assertIn("Spear", gal["categorias"])

    def test_sheet_shows_levels_1_and_20_costs_and_recommended_supports(self):
        sheet = bs.skill_sheet("Trail of Caltrops", eco=self.eco)
        eff = sheet["efeitos"][0]
        self.assertEqual(eff["linhas"][0], {"texto": "159 to 238 base Physical Damage", "nivel": 20, "nivel1": "6 to 9 base Physical Damage"})
        self.assertEqual(eff["linhas"][1], {"texto": "Maim on Hit"})
        self.assertEqual(eff["dados"], {"custo": "5 Mana", "reserva": "30 spirit"})  # custo igual no 1 e no 20: uma vez só
        self.assertEqual([r["nome"] for r in sheet["supports_recomendados"]], ["Multishot II"])
        self.assertIn("maim", [k["nome"] for k in sheet["keywords"]])
        with self.assertRaises(ValueError):
            bs.skill_sheet("Não Existe", eco=self.eco)


    # ---------- medidor ----------
    def _meter_state(self):
        real = bs.index
        p = mock.patch.object(bs, "index", lambda eco=None: real(eco or self.eco))  # o mapa falso, não o importado
        p.start()
        self.addCleanup(p.stop)
        bs.create(self.eco, "medidor", "Trail of Caltrops")
        bs.edit(self.eco, "medidor", [
            {"op": "vetor", "keyword": "projectile", "registro": "support:multishot", "criar_keyword": True},
            {"op": "vetor", "keyword": "poison", "registro": "unique:lorrata", "criar_keyword": True},
            {"op": "vetor", "keyword": "projectile", "registro": "passive:a"},
            {"op": "vetor", "keyword": "poison", "nome": "Ideia solta do autor"},
            {"op": "vetor", "keyword": "projectile", "nome": "Ricochet I", "estado": "nao funciona", "motivo": "CannotChain"},
        ])
        return bs.load("medidor")

    def test_meter_plan_sorts_vectors_by_how_pob_reads_them(self):
        st = self._meter_state()
        ids = {v["nome"]: v["id"] for v in st["vetores"]}
        equip = {"slot": "Weapon 1", "texto": "Rarity: UNIQUE", "base": "Hardwood Spear", "arquivo": "spear"}
        with mock.patch.object(bs, "_unique_item", side_effect=lambda n: equip if n == "Splinter of Lorrata" else None):
            plan = bs.meter_plan(st)
        self.assertEqual([x["nome"] for x in plan["supports"]], ["Multishot II"])
        self.assertEqual([(x["nome"], x["slot"]) for x in plan["itens"]], [("Splinter of Lorrata", "Weapon 1")])
        self.assertEqual([(x["nome"], x["linhas"]) for x in plan["mods"]], [("Projectile Damage", ["10% increased Projectile Damage"])])
        self.assertEqual([x["nome"] for x in plan["fora"]], ["Ideia solta do autor"])
        self.assertIn("escrito à mão", plan["fora"][0]["motivo"])
        self.assertEqual(plan["descartados"], [{"id": ids["Ricochet I"], "nome": "Ricochet I", "estado": "não funciona"}])
        self.assertEqual(plan["assinatura"], sorted([ids["Multishot II"], ids["Splinter of Lorrata"], ids["Projectile Damage"]]))
        # atrapalha sai do fluxo medido como "não funciona"; enchimento fica dentro
        bs.edit(self.eco, "medidor", [{"op": "estado", "id": ids["Multishot II"], "estado": "atrapalha", "motivo": "x"},
                                      {"op": "estado", "id": ids["Projectile Damage"], "estado": "enchimento", "motivo": "cor"}])
        with mock.patch.object(bs, "_unique_item", side_effect=lambda n: equip if n == "Splinter of Lorrata" else None):
            plan = bs.meter_plan(bs.load("medidor"))
        self.assertEqual(plan["supports"], [])
        self.assertIn("Multishot II", [x["nome"] for x in plan["descartados"]])
        self.assertIn("Projectile Damage", [x["nome"] for x in plan["mods"]])

    def test_side_effects_skip_the_metric_and_ignore_rounding_noise(self):
        before = {"ProjectileCount": 1, "PoisonDPS": 0, "CombinedAvg": 50, "Duration": 8.001}
        after = {"ProjectileCount": 3, "PoisonDPS": 31.416, "CombinedAvg": 80, "Duration": 8.004}
        self.assertEqual(bs._side(before, after, "CombinedAvg"), {"projéteis": [1, 3], "poison DPS": [0, 31.42]})

    def test_unique_item_keeps_the_implicit_once_and_picks_the_slot_by_base(self):
        uniques = [{"name": "Splinter of Lorrata", "base": "Hardwood Spear",
                    "lines": ["Grants Skill: Spear Throw", "Always Poison on Hit with this weapon"]},
                   {"name": "Anel", "base": "Iron Ring", "lines": ["+10 to Strength"]}]
        bases = {"Hardwood Spear": {"file": "spear.lua", "implicit": "Grants Skill: Spear Throw"},
                 "Iron Ring": {"file": "ring.lua", "implicit": ""}}
        with mock.patch("src.lab.data.load_uniques", return_value=uniques), mock.patch("src.lab.data.all_bases", return_value=bases):
            spear, ring = bs._unique_item("Splinter of Lorrata"), bs._unique_item("Anel")
            self.assertIsNone(bs._unique_item("Não existe"))
        self.assertEqual(spear["slot"], "Weapon 1")
        self.assertEqual(spear["texto"].count("Grants Skill: Spear Throw"), 1)
        self.assertIn("Implicits: 1", spear["texto"])
        self.assertEqual((ring["slot"], "Implicits: 0" in ring["texto"]), ("Ring 1", True))

    def test_record_measure_keeps_history_what_changed_and_each_vector_share(self):
        st = self._meter_state()
        ids = {v["nome"]: v["id"] for v in st["vetores"]}
        ms, lo = ids["Multishot II"], ids["Splinter of Lorrata"]
        first = {"data": "2026-12-06", "nivel": 60, "metrica": "CombinedAvg", "fluxo": 100.0, "assinatura": [lo, ms],
                 "por_vetor": [{"id": lo, "soma_pct": 250.0}, {"id": ms, "soma_pct": -20.0}]}
        out = bs.record_measure("medidor", first)
        self.assertEqual(out["historico"], 1)
        self.assertNotIn("mudou", out["medicao"])
        second = {"data": "2026-12-06", "nivel": 45, "metrica": "CombinedAvg", "fluxo": 120.0, "assinatura": [lo],
                  "por_vetor": [{"id": lo, "soma_pct": 300.0}]}
        out = bs.record_measure("medidor", second)["medicao"]
        self.assertEqual(out["mudou"], ["−Multishot II", "nível 60 → 45"])
        self.assertEqual(out["desde_anterior_pct"], 20.0)
        vs = {v["nome"]: v for v in bs.load("medidor")["vetores"]}
        self.assertEqual(vs["Splinter of Lorrata"]["soma"]["pct"], 300.0)
        self.assertNotIn("soma", vs["Multishot II"])  # fora da última medição: o número antigo sai
        third = {"data": "2026-12-06", "nivel": 45, "metrica": "CombinedDPS", "fluxo": 5.0, "assinatura": [lo], "por_vetor": []}
        self.assertNotIn("desde_anterior_pct", bs.record_measure("medidor", third)["medicao"])  # métricas diferentes não se comparam

    def test_meter_status_flags_a_flow_changed_after_the_measure(self):
        st = self._meter_state()
        self.assertEqual(bs.meter_status(st), {"medido": False})
        with mock.patch.object(bs, "_unique_item", return_value=None):
            sig = bs.meter_plan(st)["assinatura"]
            bs.record_measure("medidor", {"data": "2026-12-06", "nivel": 60, "metrica": "CombinedAvg", "fluxo": 1.0,
                                          "assinatura": sig, "por_vetor": []})
            self.assertTrue(bs.meter_status(bs.load("medidor"))["atualizado"])
            vid = next(v["id"] for v in st["vetores"] if v["nome"] == "Multishot II")
            bs.edit(self.eco, "medidor", [{"op": "estado", "id": vid, "estado": "caro demais", "motivo": "teste"}])
            self.assertFalse(bs.meter_status(bs.load("medidor"))["atualizado"])

    # ---------- montar sozinho ----------
    def _fake_flow(self):
        """PoB falso: Multishot dá +50% sempre; Lasting Toxins (nó de poison) só soma depois que a Splinter aplica veneno."""
        def flow_runner(lab, skill, cls, level, weapon, hyp, pick, base_config=None, **_kw):
            def run(pieces):
                names = {x["nome"] for x in pieces}
                v = 100.0 * (1.5 if "Multishot II" in names else 1)
                poison = "Splinter of Lorrata" in names
                v *= 1.2 if poison else 1
                v *= 1.4 if poison and "Lasting Toxins" in names else 1
                return {"CombinedAvg": v, "Speed": 0, "PoisonChance": 100 if poison else 0}
            return run
        return flow_runner

    def _auto_setup(self):
        from src.lab import brainstorm_auto as auto
        self.catalog.ordered.append({"id": "notable:lasting", "name": "Lasting Toxins", "kind": "NOTABLE", "tags": ["poison"],
                                     "texts": [{"text": "20% increased Poison Duration"}],
                                     "links": [{"relation": "AMPLIFIES", "concept": "POISON", "label": "Poison"}]})
        bs._index_cache.pop("key", None)
        real = bs.index
        patches = [mock.patch.object(bs, "index", lambda eco=None: real(eco or self.eco)),
                   mock.patch.object(bs, "flow_runner", self._fake_flow()),
                   mock.patch.object(bs, "_unique_item", lambda n: {"slot": "Weapon 1", "texto": "x", "base": "Hardwood Spear",
                                                                     "arquivo": "spear"} if n == "Splinter of Lorrata" else None),
                   mock.patch.object(bs, "skill_sheet", lambda *a, **k: {"supports_recomendados": []}),
                   mock.patch("src.lab.data.load_uniques", return_value=[{"name": "Splinter of Lorrata", "base": "Hardwood Spear", "lines": []}]),
                   mock.patch("src.lab.data.all_bases", return_value={"Hardwood Spear": {"file": "spear.lua"}}),
                   mock.patch("src.lab.data._gems_by_name", return_value={})]
        for pt in patches:
            pt.start()
            self.addCleanup(pt.stop)
        bs.create(self.eco, "auto", "Trail of Caltrops")
        return auto

    def test_auto_starter_uses_supports_and_nodes_but_no_uniques(self):
        auto = self._auto_setup()
        res = auto.run(None, bs.load("auto"), "Spear", "Huntress", "Jagged Spear", 60, eco=self.eco, tempo=60, foco="completo")
        rep = res["relatorio"]
        self.assertEqual([r["escolhido"] for r in rep["rodadas"] if r["escolhido"]], ["Multishot II"])
        self.assertNotIn("Splinter of Lorrata", str(rep["rodadas"]))  # unique é degrau 4: fora da starter
        self.assertEqual((rep["inicio"], rep["fim"], rep["metrica"]), (100.0, 150.0, "CombinedAvg"))
        self.assertIn("acabaram os encaixes ou os candidatos", rep["parou"])  # o único candidato já entrou
        self.assertIn("; árvore: ", rep["parou"])  # a árvore vem por último, numa fase própria

    def test_auto_unbalanced_follows_the_chain_and_explains_it(self):
        auto = self._auto_setup()
        res = auto.run(None, bs.load("auto"), "Spear", "Huntress", "Jagged Spear", 60, eco=self.eco, tempo=60, trilha="desbalanceada",
                       foco="completo")
        rep = res["relatorio"]
        picks = [r for r in rep["rodadas"] if r["escolhido"]]
        self.assertEqual([r["escolhido"] for r in picks], ["Multishot II", "Splinter of Lorrata", "Lasting Toxins"])
        splinter, lasting = picks[1], picks[2]
        self.assertEqual(splinter["abriu"], ["poison"])  # o mapa diz que ela produz poison, e o PoB confirmou a chance
        self.assertEqual(lasting["via"], "Splinter of Lorrata")
        # o nó entra antes da fase da árvore porque liga numa keyword aberta pela Splinter; sozinho não somava nada
        self.assertEqual((lasting["fase"], lasting["sozinho"], lasting["sinergia"]), ("principal", 0.0, None))
        self.assertIn("Liga poison ao fluxo", " ".join(rep["historia"]))
        self.assertIn("só vale com as peças anteriores", " ".join(rep["historia"]))
        # vetores para o quadro: o nó de poison vai para a keyword nova, aberta pela Splinter
        out = auto.apply(self.eco, "auto", res)
        self.assertEqual(out["vetores_novos"], 3)
        vs = {v["nome"]: v for v in bs.load("auto")["vetores"]}
        self.assertEqual({v["estado"] for v in vs.values()}, {"funciona"})
        self.assertEqual(vs["Splinter of Lorrata"]["keyword"], "poison")
        self.assertIn("rodada 2", vs["Splinter of Lorrata"]["motivo"])
        self.assertEqual(bs.load("auto")["montagem"]["fim"], rep["fim"])
        self.assertEqual(auto.apply(self.eco, "auto", res)["vetores_novos"], 0)  # repetir não duplica

    def test_auto_respects_discarded_vectors(self):
        auto = self._auto_setup()
        bs.edit(self.eco, "auto", [{"op": "vetor", "keyword": "projectile", "registro": "support:multishot", "criar_keyword": True,
                                    "estado": "nao funciona", "motivo": "o autor descartou"}])
        res = auto.run(None, bs.load("auto"), "Spear", "Huntress", "Jagged Spear", 60, eco=self.eco, tempo=60, foco="completo")
        self.assertNotIn("Multishot II", str(res["relatorio"]["rodadas"]))

    def test_resource_links_drop_negated_and_conditional_producers(self):
        """O mapa leu "cannot generate Frenzy Charges" e "Generating a Power Charge ... Empowers" como "gera": a config honesta
        ligaria cargas que ninguém gera."""
        ferocity = {"textos": ["Supported Skills cannot generate Frenzy Charges"], "relacoes": [
            {"rel": "GENERATES", "conceito": "FRENZYCHARGE", "label": "Frenzy Charge"}], "mapa": [
            {"verbo": "CONSUMES", "recurso": "frenzy charge", "conceito": "FRENZYCHARGE", "texto": "consume a Frenzy Charge"}]}
        self.assertEqual(bs.resource_links(ferocity), {"FRENZYCHARGE": ("frenzy charge", {"CONSUMES", "READS"})})
        self.assertEqual(bs.produced_config(ferocity), {})
        sparks = {"textos": [], "relacoes": [], "mapa": [{"verbo": "PRODUCES", "recurso": "power charge", "conceito": "POWERCHARGE",
                                                          "texto": "Generating a Power Charge with supported Skills Empowers 3 Attacks"}]}
        self.assertEqual(bs.resource_links(sparks)["POWERCHARGE"][1], {"READS"})
        caltrops = {"textos": ["Maim on Hit"], "relacoes": [], "mapa": [{"verbo": "PRODUCES", "recurso": "maim", "conceito": "MAIM",
                                                                          "texto": "Maim on Hit"}]}
        self.assertEqual(bs.produced_config(caltrops), {"conditionEnemyMaimed": True})
        orb = {"textos": [], "relacoes": [], "mapa": [{"verbo": "PRODUCES", "recurso": "lightning infusion", "conceito": "LIGHTNINGINFUSION",
                                                       "texto": "The Orb leaves behind a Lightning Infusion Remnant when it expires"}]}
        self.assertTrue(bs.produced_config(orb).get("arcLightningInfused"))

    def test_core_setup_puts_meta_in_group_and_core_skills_turn_on_config(self):
        """Spell Totem nas peças do núcleo entra no grupo antes da skill; o Orb of Storms do núcleo não é medido, mas a
        Lightning Infusion que ele gera liga o Arc infundido."""
        orb_map = [{"verbo": "PRODUCES", "recurso": "lightning infusion", "conceito": "LIGHTNINGINFUSION",
                    "texto": "The Orb leaves behind a Lightning Infusion Remnant when it expires"}]
        items = {"t": {"nome": "Spell Totem", "grupo": "SKILL", "tipo": "META", "textos": [], "relacoes": [], "mapa": []},
                 "o": {"nome": "Orb of Storms", "grupo": "SKILL", "tipo": "SKILL", "textos": [], "relacoes": [], "mapa": orb_map}}
        idx = types.SimpleNamespace(items=items)
        state = {"nucleo": {"skills": ["Arc", "Orb of Storms"], "pecas": ["Spell Totem", "peça sem registro"]}}
        metas, cfg = bs.core_setup(state, idx)
        self.assertEqual(metas, ["Spell Totem"])
        self.assertTrue(cfg.get("arcLightningInfused"))
        self.assertEqual(bs.core_setup({"nucleo": {"skills": ["Arc"], "pecas": []}}, idx), ([], {}))

    def test_class_for_resolves_ascendancy_base_class(self):
        lab = types.SimpleNamespace(classes={"Druid": {"ascendancies": {"Oracle": 1}}, "Witch": {"ascendancies": {"Lich": 1}}})
        self.assertEqual(bs.class_for(lab, "Sorceress", "Oracle"), "Druid")
        self.assertEqual(bs.class_for(lab, "Sorceress", None), "Sorceress")
        with self.assertRaises(ValueError):
            bs.class_for(lab, "Druid", "Nada")

    def test_auto_resources_follow_the_economy_and_reward_synergy(self):
        """Foco recursos: Caltrops gera maim; o nó de ascendência lê maim e gera poison; o support gasta poison e só vale
        com o nó. Multishot (sem recurso) e o notável ficam de fora."""
        auto = self._auto_setup()
        self.catalog.ordered += [
            {"id": "asc:cripple", "name": "Crippling Venom", "kind": "ASCENDANCY_NODE", "ascendancy": "Pathfinder", "tags": [],
             "texts": [{"text": "30% more Damage against Maimed Enemies"}, {"text": "Poison Maimed Enemies on Hit"}], "links": []},
            {"id": "asc:other", "name": "Far Shot", "kind": "ASCENDANCY_NODE", "ascendancy": "Deadeye", "tags": [],
             "texts": [{"text": "Maimed enemies take 5% increased damage"}], "links": []},
            {"id": "support:feast", "name": "Venom Feast", "kind": "SUPPORT", "tags": ["support"],
             "texts": [{"text": "Consumes Poison on Hit to deal more Damage"}], "links": []}]
        base = len(self.eco.records)
        self.eco.records += [{"id": "asc:cripple", "name": "Crippling Venom", "kind": "ASCENDANCY_NODE", "tags": [], "lines": []},
                             {"id": "asc:other", "name": "Far Shot", "kind": "ASCENDANCY_NODE", "tags": [], "lines": []},
                             {"id": "support:feast", "name": "Venom Feast", "kind": "SUPPORT", "tags": [], "lines": []}]
        self.eco.edges += [{"i": base, "resource": "maim", "verb": "READS", "text": "30% more Damage against Maimed Enemies"},
                           {"i": base, "resource": "poison", "verb": "PRODUCES", "text": "Poison Maimed Enemies on Hit"},
                           {"i": base + 1, "resource": "maim", "verb": "READS", "text": "Maimed enemies take 5% increased damage"},
                           {"i": base + 2, "resource": "poison", "verb": "CONSUMES", "text": "Consumes Poison on Hit"}]
        bs._index_cache.pop("key", None)

        seen = {}

        def flow_runner(lab, skill, cls, level, weapon, hyp, pick, base_config=None, **_kw):
            seen["base"] = base_config

            def run(pieces):
                names = {x["nome"] for x in pieces}
                if "Crippling Venom" in names:
                    seen["piece"] = next(x for x in pieces if x["nome"] == "Crippling Venom").get("config")
                v = 100.0 * (1.5 if "Multishot II" in names else 1) * (1.3 if "Crippling Venom" in names else 1)
                v *= 1.1 if "Far Shot" in names else 1
                v *= 1.6 if {"Crippling Venom", "Venom Feast"} <= names else 1
                return {"CombinedAvg": v, "Speed": 0}
            return run
        with mock.patch.object(bs, "flow_runner", flow_runner):
            res = auto.run(None, bs.load("auto"), "Spear", "Huntress", "Jagged Spear", 60, eco=self.eco, tempo=60)
        rep = res["relatorio"]
        picks = [r for r in rep["rodadas"] if r["escolhido"]]
        self.assertEqual([r["escolhido"] for r in picks], ["Crippling Venom", "Venom Feast"])
        self.assertNotIn("Multishot II", str(rep["rodadas"]))  # não toca recurso nenhum: vem depois
        self.assertNotIn("Far Shot", [r["escolhido"] for r in picks])  # outra ascendência: uma por personagem
        self.assertEqual(rep["ascendencia"], "Pathfinder")
        feast = picks[1]
        self.assertEqual((feast["via"], feast["sozinho"], feast["keyword"]), ("Crippling Venom", 0.0, "poison"))
        self.assertEqual(picks[0]["abriu"], ["poison"])
        ledger = {r["recurso"]: r for r in rep["recursos"]}
        self.assertEqual(ledger["maim"]["estado"], "fecha: gera e usa")
        self.assertEqual(ledger["poison"]["papeis"], {"gera": ["Crippling Venom"], "gasta": ["Venom Feast"]})
        text = " ".join(rep["historia"])
        self.assertIn("Foco recursos: a skill toca maim", text)
        self.assertIn("Recurso poison (fecha: gera e usa)", text)
        self.assertEqual(rep["foco"], "recursos")
        # config honesta: a skill gera maim (inimigo com maim ligado); o nó gera poison e leva a condição dele junto
        self.assertEqual(seen["base"], {"conditionEnemyMaimed": True})
        self.assertEqual(seen["piece"], {"conditionEnemyPoisoned": True})

    def test_entry_by_attribute_lists_classes_weapons_uniques_and_gems_with_their_resources(self):
        node = {"id": "asc:node", "name": "Fateful Vision", "kind": "ASCENDANCY_NODE", "tags": [], "ascendancy": "Oracle",
                "texts": [{"text": "Maim on Hit"}], "links": [], "is_notable": True}
        small = {"id": "asc:small", "name": "Spell Damage", "kind": "ASCENDANCY_NODE", "tags": [], "ascendancy": "Oracle",
                 "texts": [{"text": "12% increased Spell Damage"}], "links": []}
        self.catalog.ordered += [node, small]
        self.catalog.entries = {e["id"]: e for e in self.catalog.ordered}
        self.eco.records[2]["owner"] = "Wrapped Quarterstaff"
        self.eco.records.append({"id": "unique:ring", "name": "Ventor's Gamble", "kind": "UNIQUE", "tags": [], "owner": "Gold Ring",
                                 "lines": ["+10% to all Elemental Resistances"]})
        bs._index_cache["bases_by_name"] = {
            "Wrapped Quarterstaff": {"name": "Wrapped Quarterstaff", "item_class": "Warstaff", "release_state": "released",
                                     "requirements": {"dexterity": 10, "intelligence": 10, "level": 1},
                                     "visual_identity": {"dds_file": "Art/2DItems/Weapons/Warstaff01.dds"}},
            "Gold Ring": {"name": "Gold Ring", "item_class": "Ring", "release_state": "released", "requirements": {"level": 1}},
            "Crude Bow": {"name": "Crude Bow", "item_class": "Bow", "release_state": "released", "requirements": {"dexterity": 5}}}
        bs._index_cache["unique_art"] = {"Splinter of Lorrata": "https://img/lorrata.png"}
        rows = {"Monk1": {"name": "Martial Artist", "character": ["Metadata/Characters/DexInt/DexIntFourb", "Monk"]},
                "Druid1": {"name": "Oracle", "character": ["Metadata/Characters/StrInt/StrIntFourb", "Druid"],
                           "passive_tree_image": "Art/2DArt/BaseClassIllustrations/OracleAscendancy.dds"},
                "Shadow1": {"name": "[DNT-UNUSED] Fisher", "character": ["Metadata/Characters/DexInt/x", "Shadow"]}}
        with mock.patch.object(bs, "_ascendancy_rows", return_value=rows):
            out = bs.entry_by_attributes(["dex", "INT"], eco=self.eco)
            only_str = bs.entry_by_attributes(["STR"], eco=self.eco)
        self.assertEqual(out["atributos"], ["DEX", "INT"])
        self.assertEqual([a["nome"] for a in out["ascendencias"]], ["Martial Artist"])  # Oracle pede STR, DNT fora
        self.assertEqual(out["ascendencias"][0]["encaixe"], "exato")
        weapons = {w["nome"]: w["encaixe"] for w in out["armas"]}
        self.assertEqual(weapons, {"Quarterstaff": "exato", "Bow": "parcial"})
        uq = {u["nome"]: u for u in out["uniques"]}
        self.assertEqual(uq["Splinter of Lorrata"]["imagem"], "https://img/lorrata.png")
        self.assertEqual(uq["Splinter of Lorrata"]["textos"], ["Always Poison on Hit with this weapon"])
        self.assertEqual(uq["Splinter of Lorrata"]["mapa"][0]["verbo"], "PRODUCES")
        self.assertEqual(uq["Ventor's Gamble"]["encaixe"], "livre")  # anel não pede atributo
        self.assertEqual([s["nome"] for s in out["skills"]], ["Trail of Caltrops", "Bone Blast"])  # g e b
        self.assertEqual([s["nome"] for s in out["supports"]], [])  # o support falso não tem cor
        self.assertEqual(only_str["skills"], [])
        self.assertNotIn("Splinter of Lorrata", {u["nome"] for u in only_str["uniques"]})
        with mock.patch.object(bs, "_ascendancy_rows", return_value=rows):
            oracle = bs.entry_by_attributes(["STR", "INT"], eco=self.eco)["ascendencias"]
        self.assertEqual([(a["nome"], [n["nome"] for n in a["nos"]]) for a in oracle], [("Oracle", ["Fateful Vision"])])
        self.assertIn("format=jpg", oracle[0]["imagem"])
        with self.assertRaises(ValueError):
            bs.entry_by_attributes([], eco=self.eco)


if __name__ == "__main__":
    unittest.main()
