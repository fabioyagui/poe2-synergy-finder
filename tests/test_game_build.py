"""Arquivos .build do Build Planner do jogo (src/lab/game_build.py): só funções puras, com árvore, RePoE e gems de mentira."""
import json
import tempfile
import unittest
from pathlib import Path

from src.lab import game_build
from tests.test_guide_export import stage_xml

TREE = {"nodes": {
    "300": {"name": "WARRIOR", "classesStart": ["Warrior"], "connections": [{"id": 101}, {"id": 103}]},
    "101": {"name": "Melee Damage", "connections": [{"id": 100}]},
    "100": {"name": "Smash", "isNotable": True, "connections": [{"id": 102}]},
    "102": {"name": "Giant's Blood", "isKeystone": True, "connections": []},
    "103": {"name": "Attribute", "isAttribute": True, "connections": []},
    "201": {"name": "Smith of Kitava", "isAscendancyStart": True, "ascendancyName": "Smith of Kitava", "connections": [{"id": 200}]},
    "200": {"name": "Smith's Masterwork", "isNotable": True, "ascendancyName": "Smith of Kitava", "connections": []},
}}
REPOE = {"roots": [300], "passives": {
    "300": {"id": "marauder594"}, "101": {"id": "melee2"}, "100": {"id": "melee_notable1"},
    "102": {"id": "passive_keystone_giants_blood"}, "103": {"id": "attributes5"},
    "201": {"id": "AscendancyWarrior3Start"}, "200": {"id": "AscendancyWarrior3Notable6_0"}}}
GEMS = {"Shield Wall": "Metadata/Items/Gem/SkillGemShieldWall", "Heavy Swing": "Metadata/Items/Gems/SupportGemHeavySwing",
        "Brutality I": "Metadata/Items/Gems/SupportGemBrutality", "Boneshatter": "Metadata/Items/Gems/SkillGemBoneshatter",
        "Infernal Cry": "Metadata/Items/Gems/SkillGemInfernalCry"}
UNLOCK = {"Shield Wall": 22, "Boneshatter": 1, "Infernal Cry": 10}


class GameBuildTests(unittest.TestCase):
    def test_passives_follow_the_tree_from_the_class_root_and_asc_start_comes_first(self):
        # nós fora de ordem no XML (e a raiz no meio): o caminho sai da raiz; a ascendência depois, começando pelo inicial
        root = game_build.ET.fromstring(stage_xml(31, "102,200,300,201,100,103,101", [], {}))
        ids = [p["id"] for p in game_build.passives_of(root, TREE, REPOE)]
        self.assertEqual(ids, ["melee2", "attributes5", "melee_notable1", "passive_keystone_giants_blood",
                               "AscendancyWarrior3Start", "AscendancyWarrior3Notable6_0"])

    def test_skills_items_and_files(self):
        items = {"1": "Rarity: MAGIC\nSlim Mace (Weapon 1)\nItem Level: 15\nQuality: 20\nLevelReq: 10\nImplicits: 0\nAdds 6 to 11 Physical Damage",
                 "2": "Rarity: MAGIC\nBraced Tower Shield (Weapon 2)\nArmour: 127\nLevelReq: 12\nImplicits: 1\nGrants Skill: Raise Shield\n+56 to Armour",
                 "3": "Rarity: NORMAL\nIron Cuirass\nQuality: 20", "4": "Rarity: MAGIC\nLife Flask\nLevelReq: 3\nImplicits: 0"}
        xml = stage_xml(15, "300,101,100", [("", [("Boneshatter", 5), ("Heavy Swing", 1)]),
                                             ("", [("Shield Wall", 9), ("Heavy Swing", 1), ("Brutality I", 1)]),
                                             ("granted", [("Raise Shield", 1)]),
                                             ("Weapon 1 Swap", [("Infernal Cry", 5)])], items)
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "L15.xml").write_text(xml, encoding="utf-8")
            (Path(d) / "L31.xml").write_text(xml.replace('level="15"', 'level="31"'), encoding="utf-8")
            out = Path(d) / "jogo"
            paths = game_build.write_files(Path(d), "Teste", dest=out, link="https://x", tree=TREE, repoe=REPOE,
                                           gem_ids=GEMS, asc_keys={"Smith of Kitava": "Warrior3"}, unlock=UNLOCK.get)
            self.assertEqual([p.name for p in paths], ["Act 1 - Teste.build", "Act 2 - Teste.build", "Act 3 - Teste.build",
                                                       "Act 4 - Teste.build", "Interlude - Teste.build"])
            b = json.loads(paths[0].read_text(encoding="utf-8"))
        self.assertEqual((b["name"], b["author"], b["link"], b["ascendancy"]), ("Act 1 - Teste", "Finder (lab)", "https://x", "Warrior3"))
        self.assertNotIn("etapa", b)
        self.assertEqual([p["id"] for p in b["passives"]], ["melee2", "melee_notable1"])
        self.assertEqual(b["skills"], [
            {"id": "Metadata/Items/Gems/SkillGemBoneshatter", "support_skills": [{"id": "Metadata/Items/Gems/SupportGemHeavySwing"}]},
            {"id": "Metadata/Items/Gem/SkillGemShieldWall", "level_interval": [22, 100],
             "support_skills": [{"id": "Metadata/Items/Gems/SupportGemHeavySwing"}, {"id": "Metadata/Items/Gems/SupportGemBrutality"}]},
            {"id": "Metadata/Items/Gems/SkillGemInfernalCry", "level_interval": [10, 100]}])   # a concedida pelo escudo fica fora
        inv = {s["inventory_id"]: s for s in b["inventory_slots"]}
        self.assertEqual(inv["Weapon1"], {"additional_text": "Slim Mace\n1. Adds 6 to 11 Physical Damage", "inventory_id": "Weapon1",
                                          "level_interval": [10, 100], "slot_x": 0, "slot_y": 0})
        self.assertEqual(inv["Offhand1"]["additional_text"], "Braced Tower Shield\n1. Grants Skill: Raise Shield\n2. +56 to Armour")
        self.assertEqual(inv["BodyArmour1"], {"additional_text": "Iron Cuirass", "inventory_id": "BodyArmour1",
                                              "level_interval": [1, 100], "slot_x": 0, "slot_y": 0})
        self.assertEqual(inv["Flask1"]["level_interval"], [3, 100])

    def test_item_fields_rare(self):
        f = game_build.item_fields("Rarity: RARE\nDoom Guard\nBraced Tower Shield\nArmour: 127\nLevelReq: 12\nImplicits: 0\n+56 to Armour\n{crafted}+10 to maximum Life")
        self.assertEqual(f, {"base": "Braced Tower Shield", "req": 12, "mods": ["+56 to Armour", "+10 to maximum Life"]})


if __name__ == "__main__":
    unittest.main()
