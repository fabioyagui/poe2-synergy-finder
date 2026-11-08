"""Detector de amplificador universal: nós candidatos, escolha gulosa e relatório de crescimento (sem PoB, sem rede)."""
import json
import tempfile
import unittest
from pathlib import Path

from src import economy, ninja_snapshots as ns
from src.lab import amplifier

TREE = {"nodes": {
    "1": {"name": "Start", "ascendancyName": "Gem", "isAscendancyStart": True, "connections": [{"id": 2}, {"id": 5}]},
    "2": {"name": "Small", "ascendancyName": "Gem", "connections": [{"id": 3}]},
    "3": {"name": "Big", "ascendancyName": "Gem", "isNotable": True, "connections": []},
    "5": {"name": "Pre", "ascendancyName": "Gem", "connections": [{"id": 6}]},
    "6": {"name": "Choice", "ascendancyName": "Gem", "isNotable": True, "isMultipleChoice": True,
          "connections": [{"id": 7}, {"id": 8}]},
    "7": {"name": "Option A", "ascendancyName": "Gem", "isMultipleChoiceOption": True},
    "8": {"name": "Option B", "ascendancyName": "Gem", "isMultipleChoiceOption": True},
    "9": {"name": "Other", "ascendancyName": "Other", "isNotable": True},
}}


class FakeLab:
    """PoB falso: DPS = 100 + bônus dos nós alocados; plan() devolve o caminho a partir do início."""
    paths = {3: [2, 3], 5: [5]}
    bonus = {3: 30, 7: 50, 8: 40}

    def __init__(self):
        self.nodes, self.asc = set(), None

    def new_build(self, cls, level, ascendancy=None, weapon=None):
        self.asc, self.nodes = ascendancy, ({1} if ascendancy else set())

    def group(self, gems):
        return 1

    def select(self, g):
        pass

    def config(self, c):
        pass

    def allocated(self):
        return set(self.nodes)

    def plan(self, node):
        if node not in self.paths:
            raise RuntimeError("Este ponto possui escolhas")
        return {"add_ids": self.paths[node]}

    def set_nodes(self, cls, nodes, asc):
        self.nodes = set(nodes)

    def stats(self, fields, minion=False):
        return {"CombinedDPS": 100 + sum(self.bonus.get(n, 0) for n in self.nodes), "TotalEHP": 1000, "minion": None}

    def export_xml(self):
        return '<Skills><Skill mainActiveSkill="1"><Gem nameSpec="Arc"/></Skill></Skills>'

    def equip(self, slot, text):
        self.equipped = getattr(self, "equipped", {}) | {slot: text}


class GrantedLab(FakeLab):
    """Com o nó 3 alocado, o PoB tem um segundo grupo concedido pela árvore, com dano só na parte 2."""
    def export_xml(self):
        extra = '<Skill source="Tree:3"><Gem nameSpec="Bells"/></Skill>' if 3 in self.nodes else ""
        return '<Skills><Skill mainActiveSkill="1"><Gem nameSpec="Arc"/></Skill>' + extra + "</Skills>"

    def select_part(self, group, part, active=1):
        if part > 2:
            raise RuntimeError("sem parte")
        self.part = (group, part)

    def select(self, group, active=1, part=None):
        self.part = None

    def load_xml(self, xml, name):
        pass

    def stats(self, fields, minion=False):
        if getattr(self, "part", None) == (2, 2):
            return {"CombinedDPS": 25, "TotalEHP": 1000, "minion": None}
        if getattr(self, "part", None) == (2, 1):
            return {"CombinedDPS": 0, "TotalEHP": 1000, "minion": None}
        return super().stats(fields, minion)


class AmplifierTests(unittest.TestCase):
    def test_candidates_include_choice_options_and_predecessor(self):
        cands, names, parent = amplifier.ascendancy_nodes(TREE, "Gem")
        self.assertEqual(cands, [3, 7, 8])  # notável e opções; não o início, nem o nó de escolha, nem outra ascendência
        self.assertEqual((parent[7], parent[8], parent[("antes", 6)]), (6, 6, 5))
        self.assertEqual(names[7], "Option A")

    def test_greedy_takes_one_option_per_choice_within_budget(self):
        cands, names, parent = amplifier.ascendancy_nodes(TREE, "Gem")
        row = amplifier.measure_skill(FakeLab(), "Cls", "Gem", "Arc", None, 80, 20, 5, cands, names, {}, parent)
        # Option A (50 em 3 pontos) e Big (30 em 2): 5 pontos; Option B fica de fora (mesma escolha).
        self.assertEqual(sorted(row["nos"]), ["Big", "Option A"])
        self.assertEqual((row["base"], row["melhor"], row["pontos"]), (100.0, 180.0, 5))
        self.assertAlmostEqual(row["ganho"], 0.8)

    def test_granted_skill_damage_is_added(self):
        cands, names, parent = amplifier.ascendancy_nodes(TREE, "Gem")
        row = amplifier.measure_skill(GrantedLab(), "Cls", "Gem", "Arc", None, 80, 20, 2, cands, names, {}, parent)
        # Big: +30 na skill principal e +25 da skill concedida (melhor parte), sobre 100.
        self.assertEqual((row["nos"], row["melhor"]), (["Big"], 155.0))
        self.assertEqual(row["ehp_ganho"], 0.0)

    def test_gear_kit_is_equipped_on_both_builds(self):
        lab = FakeLab()
        cands, names, parent = amplifier.ascendancy_nodes(TREE, "Gem")
        amplifier.measure_skill(lab, "Cls", "Gem", "Arc", None, 80, 20, 2, cands, names, {}, parent,
                                amplifier.GEAR_KIT)
        self.assertEqual(set(lab.equipped), set(amplifier.GEAR_KIT))
        self.assertIn("Rune: Iron Rune", amplifier.GEAR_KIT["Body Armour"].splitlines())

    def test_budget_cuts_expensive_paths(self):
        cands, names, parent = amplifier.ascendancy_nodes(TREE, "Gem")
        row = amplifier.measure_skill(FakeLab(), "Cls", "Gem", "Arc", None, 80, 20, 2, cands, names, {}, parent)
        self.assertEqual(row["nos"], ["Big"])


class ToolMassTests(unittest.TestCase):
    def test_tool_group_separates_gem_scaling_from_skill_multipliers(self):
        def node(name, asc, text):
            return {"id": name, "name": name, "kind": "ASCENDANCY_NODE", "ascendancy": asc, "availability": "released",
                    "tags": [], "texts": [{"original": text, "text": text}]}
        m = economy.EconomyMap.from_entities([
            node("Thaum", "Gem", "Gem Quality grants Socketed Skills an additional effect"),
            node("Implants", "Gem", "+2 to Level of all Skills with an Intelligence requirement"),
            node("Storm", "Storm", "30% more Damage per Power Charge"),
        ])
        rows = {r["ascendencia"]: r for r in m.tool_mass()}
        self.assertEqual((rows["Gem"]["ferramenta"], rows["Gem"]["skill"]), (5, 0))
        self.assertEqual(rows["Storm"]["ferramenta"], 0)
        self.assertEqual(m.tool_mass()[0]["ascendencia"], "Gem")


class GrowthReportTests(unittest.TestCase):
    def test_growth_and_diversity(self):
        def snap(total, asc, per):
            return {"liga": "L", "total": total, "ascendencias": asc, "por_ascendencia": per}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "lg").mkdir()
            (root / "lg" / "day-3.json").write_text(json.dumps(snap(100, {"Gem": 2, "Eye": 14}, {
                "Gem": {"total": 2, "skills": {"Grenade": 2}}, "Eye": {"total": 14, "skills": {"Ice Shot": 13}}})))
            (root / "lg" / "week-4.json").write_text(json.dumps(snap(100, {"Gem": 9, "Eye": 9}, {
                "Gem": {"total": 9, "skills": {"Arc": 2, "Spark": 2, "Frost Bomb": 2}},
                "Eye": {"total": 9, "skills": {"Ice Shot": 8}}})))
            rep = ns.growth_report("lg", root=root)
        gem, eye = rep["linhas"]
        self.assertEqual((gem["ascendencia"], gem["pontos"], gem["razao"]), ("Gem", 7.0, 4.5))
        self.assertEqual((gem["skills_15pct"], gem["skill_topo"], gem["troca_top"]), (3, 22, 3))
        self.assertEqual((eye["pontos"], eye["skill_topo"], eye["troca_top"]), (-5.0, 89, 0))


class MartialArtistMapTests(unittest.TestCase):
    """Martial Artist (top 1 do dia 3 da 0.5.0) saía com nota 0: equipamento, skill concedida e Combo."""

    def node(self, name, text, asc="Martial Artist", kind="ASCENDANCY_NODE"):
        return {"id": name, "name": name, "kind": kind, "ascendancy": asc, "availability": "released",
                "tags": [], "texts": [{"original": text, "text": text}]}

    def test_gear_and_granted_groups(self):
        m = economy.EconomyMap.from_entities([
            self.node("Runic Meridians", "additional Rune-only sockets:"),
            self.node("Way of the Stonefist", "Gloves you equip have their Base Type transformed to Fists of Stone while equipped, and"),
            self.node("Hollow Focus Technique", "Grants Skill: Hollow Focus"),
        ])
        row = {r["ascendencia"]: r for r in m.tool_mass()}["Martial Artist"]
        self.assertEqual((row["equipamento"], row["skill_concedida"], row["ferramenta"]), (6, 2, 0))
        self.assertEqual(sorted(row["nos_equipamento"]), ["Runic Meridians", "Way of the Stonefist"])

    def test_producer_scores_only_with_a_more_consumer(self):
        producer = self.node("Martial Master", "Gain [Combo] from all Attack Hits")
        consumer = self.node("Culmination", "Supported Skills deal 4% more Damage per [Combo]", asc="", kind="SUPPORT")
        with_consumer = economy.EconomyMap.from_entities([producer, consumer])
        alone = economy.EconomyMap.from_entities([producer])
        self.assertIn("combo", with_consumer.more_consumers)
        edge = next(e for e in with_consumer.edges if e["verb"] == "PRODUCES")
        self.assertEqual(with_consumer.score(edge), economy.EconomyMap.PRODUCER_SCORE)
        edge_alone = next(e for e in alone.edges if e["verb"] == "PRODUCES")
        self.assertEqual(alone.score(edge_alone), 0)


class EnemyTypeTests(unittest.TestCase):
    def test_enemy_types_and_comparison_report(self):
        self.assertEqual(amplifier.ENEMIES["chefe"], {"enemyIsBoss": "Boss"})
        with self.assertRaises(ValueError):
            amplifier.scan(enemy="pinnacle", lab_factory=FakeLab)
        def out(enemy, median):
            return {"nivel": 80, "pontos": 8, "gear": False, "inimigo": enemy,
                    "condicoes": f"classe base L80, inimigo L80 {enemy} sem condições",
                    "ranking": [{"ascendencia": "Witchhunter", "mediana": median, "amplitude": 0.9, "ganha_em": 17,
                                 "skills": 18, "ehp_mediana": 0.0, "melhores": ["Arc +5%"]}]}
        with tempfile.TemporaryDirectory() as tmp:
            old = amplifier.REPORTS
            amplifier.REPORTS = Path(tmp)
            try:
                path = Path(amplifier.write_comparison(out("normal", 0.54), out("chefe", 0.05)))
            finally:
                amplifier.REPORTS = old
            text = path.read_text(encoding="utf-8")
        self.assertIn("| Witchhunter | +54% | +5% | 17/18 |", text)
        self.assertIn("normal-x-chefe", path.name)


if __name__ == "__main__":
    unittest.main()
