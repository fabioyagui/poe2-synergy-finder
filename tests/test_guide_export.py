"""Guia do painel a partir de uma pasta de etapas (src/lab/guide_export.py) e o preenchimento de ícones do
overlay/tools/guia.py. Só funções puras: árvore de mentira, XMLs mínimos numa pasta temporária."""
import importlib.util
import tempfile
import unittest
from pathlib import Path

from src.lab import guide_export

PROJECT = Path(__file__).resolve().parents[1]

TREE = {"nodes": {
    "300": {"name": "WARRIOR", "classesStart": ["Warrior"]},
    "100": {"name": "Smash", "isNotable": True, "icon": "Art/2DArt/SkillIcons/passives/Smash.dds"},
    "101": {"name": "Melee Damage"},
    "102": {"name": "Giant's Blood", "isKeystone": True},
    "103": {"name": "Attribute", "isAttribute": True},
    "104": {"name": "Relentless Vindicator", "isNotable": True,
            "options": {"Warrior": {"name": "Guardian of the Forge"}}},
    "201": {"name": "Smith of Kitava", "isAscendancyStart": True, "ascendancyName": "Smith of Kitava"},
    "200": {"name": "Smith's Masterwork", "isNotable": True, "ascendancyName": "Smith of Kitava"},
}}


def stage_xml(level: int, nodes: str, gems: list, items: dict, notes: str = "") -> str:
    skills = ""
    for slot, group in gems:
        slot_attr = f' slot="{slot}"' if slot else ""
        source = ' source="Item:3:Shield"' if slot == "granted" else ""
        skills += f'<Skill enabled="true"{slot_attr if slot != "granted" else ""}{source}>' + "".join(
            f'<Gem nameSpec="{n}" level="{lv}" enabled="true"/>' for n, lv in group) + "</Skill>"
    item_xml = "".join(f'<Item id="{i}">{t}</Item>' for i, t in items.items())
    slots = "".join(f'<Slot name="{s}" itemId="{i}"/>' for s, i in {
        "Weapon 1": 1, "Weapon 2": 2, "Body Armour": 3, "Flask 1": 4}.items() if str(i) in items)
    return (f'<PathOfBuilding><Build level="{level}" className="Warrior" ascendClassName="Smith of Kitava"/>'
            f'<Skills><SkillSet>{skills}</SkillSet></Skills>'
            f'<Tree><Spec nodes="{nodes}"/></Tree><Items>{item_xml}<ItemSet>{slots}</ItemSet></Items>'
            f'<Notes>{notes}</Notes></PathOfBuilding>')


class ActMappingTests(unittest.TestCase):
    def test_act_ends_follow_the_resistance_table(self):
        self.assertEqual(guide_export.act_ends(), {1: 15, 2: 32, 3: 45, 4: 53, 5: 64})

    def test_stage_for_act_takes_the_nearest_level_and_the_respec_of_the_same_level(self):
        with tempfile.TemporaryDirectory() as d:
            for name in ("L15.xml", "L31.xml", "L31 respec - sunder.xml", "L45.xml", "L60.xml", "L65.xml", "L75.xml"):
                (Path(d) / name).write_text("<x/>", encoding="utf-8")
            files = guide_export.stage_files(Path(d))
            self.assertEqual([f["level"] for f in files], [15, 31, 45, 60, 65, 75])
            self.assertEqual(files[1]["respec"], "sunder")
            picked = {act: guide_export.stage_for_act(files, act)["level"] for act in range(1, 6)}
            self.assertEqual(picked, {1: 15, 2: 31, 3: 45, 4: 60, 5: 65})


class GuideFromFolderTests(unittest.TestCase):
    def test_variants_gems_tree_gear_and_regex(self):
        items = {"1": "Rarity: MAGIC\nSlim Mace (Weapon 1)\nItem Level: 15\nAdds 6 to 11 Physical Damage",
                 "2": "Rarity: RARE\nDoom Guard\nBraced Tower Shield\nArmour: 127\n+56 to Armour",
                 "3": "Rarity: NORMAL\nIron Cuirass\nQuality: 20", "4": "Rarity: MAGIC\nLife Flask\nQuality: 0"}
        l15 = stage_xml(15, "300,101,100,103", [("", [("Boneshatter", 5), ("Magnified Area I", 1)]),
                                                 ("granted", [("Raise Shield", 1)])], items,
                        "L15: regex para a busca nos vendedores:\nslim mace|tower|phys")
        l31 = stage_xml(31, "300,101,100,103,104,102,201,200",
                        [("", [("Shield Wall", 9), ("Heavy Swing", 1), ("Brutality I", 1)]),
                         ("Weapon 1 Swap", [("Infernal Cry", 9)])], items)
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "L15.xml").write_text(l15, encoding="utf-8")
            (Path(d) / "L31.xml").write_text(l31, encoding="utf-8")
            g = guide_export.guide_from_folder(Path(d), "teste", name="Teste", tree=TREE, updated="2026-12-06",
                                               gem_dds={"Shield Wall": "Art/2DArt/SkillIcons/4k/BruteShieldWall.dds",
                                                        "Heavy Swing": "Art/2DArt/SkillIcons/Support/4k/MeleePhys.dds"},
                                               item_dds={"Iron Cuirass": "Art/2DItems/Armours/BodyStr03.dds"})
        self.assertEqual((g["cls"], g["asc"], g["name"], g["author"]), ("Warrior", "Smith of Kitava", "Teste", "Finder (lab)"))
        self.assertEqual([v["act"] for v in g["variants"]], [1, 2, 3, 4, 5])
        self.assertEqual([v["etapa"] for v in g["variants"]], [15, 31, 31, 31, 31])
        a1, a2 = g["variants"][0], g["variants"][1]
        self.assertEqual(a1["gems"], [{"n": "Boneshatter", "sup": ["Magnified Area I"], "lv": 5}])  # concedida fica fora
        self.assertEqual(a2["gems"][1], {"n": "Infernal Cry", "sup": [], "lv": 9, "set": 2})
        self.assertEqual(a1["tree"], {"pts": 3, "ord": ["Smash"], "ids": [101, 100, 103], "ascIds": [], "key": [],
                                      "asc": [], "ascPts": 0})
        self.assertEqual(a2["tree"]["ord"], ["Smash", "Guardian of the Forge", "Giant's Blood"])
        self.assertEqual(a2["tree"]["key"], ["Giant's Blood"])
        self.assertEqual((a2["tree"]["ascIds"], a2["tree"]["asc"], a2["tree"]["ascPts"]), ([200], ["Smith's Masterwork"], 1))
        self.assertEqual(a1["gear"], ["Slim Mace", "Braced Tower Shield", "Iron Cuirass"])
        self.assertEqual(a1["regex"], "slim mace|tower|phys")
        self.assertEqual(a2["regex"], "slim mace|tower|phys")  # sem regex própria: a do ato anterior
        self.assertEqual(g["fonte"]["etapas"], [15, 31])
        cdn = guide_export.tree_view.ICON_PREFIX
        self.assertEqual(g["icons"], {"Shield Wall": cdn + "Art/2DArt/SkillIcons/BruteShieldWall.webp",
                                      "Heavy Swing": cdn + "Art/2DArt/SkillIcons/Support/MeleePhys.webp",
                                      "Iron Cuirass": cdn + "Art/2DItems/Armours/BodyStr03.webp",
                                      "Smash": cdn + "Art/2DArt/SkillIcons/passives/Smash.webp"})
        self.assertEqual(g["img"], {"cls": cdn + "classes/icon/warrior.jpg",
                                    "asc": cdn + "ascendancies/icon/poe-2-smith-of-kitava.jpg"})
        self.assertNotIn("_icons", a1["tree"])

    def test_item_base_strips_the_lab_slot_suffix(self):
        self.assertEqual(guide_export.item_base("Rarity: MAGIC\nAmber Amulet (Amulet)\n+15 to Strength"), "Amber Amulet")
        self.assertEqual(guide_export.item_base("Rarity: UNIQUE\nKaom's Heart\nGlorious Plate"), "Glorious Plate")
        self.assertIsNone(guide_export.item_base(""))


class GuiaIconsTests(unittest.TestCase):
    def test_guide_without_icons_borrows_them_by_name(self):
        spec = importlib.util.spec_from_file_location("guia", PROJECT / "overlay" / "tools" / "guia.py")
        guia = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(guia)
        guides = {"site": {"variants": [], "icons": {"Shield Wall": "u1", "Iron Cuirass": "u2", "Smash": "u3"}},
                  "finder": {"icons": {"Smash": "meu"}, "variants": [{"gems": [{"n": "Shield Wall", "sup": ["Heavy Swing"]}],
                                                        "gear": ["Iron Cuirass"], "tree": {"ord": ["Smash"], "asc": []}}]}}
        guia.fill_icons(guides)
        self.assertEqual(guides["finder"]["icons"], {"Shield Wall": "u1", "Iron Cuirass": "u2", "Smash": "meu"})
        self.assertEqual(guides["site"]["icons"], {"Shield Wall": "u1", "Iron Cuirass": "u2", "Smash": "u3"})


if __name__ == "__main__":
    unittest.main()
