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
        return {"CombinedDPS": 100 + sum(self.bonus.get(n, 0) for n in self.nodes), "minion": None}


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


if __name__ == "__main__":
    unittest.main()
