"""Juiz das etapas (src/lab/judge, PoE 2): regras puras sempre; o julgamento real no motor é pulado sem o PoB."""
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from src import pob_engine
from src.lab import judge

try:
    POB_SKIP = "" if pob_engine.setup_status()["ready"] else "Motor PoB não configurado nesta máquina"
except Exception as exc:  # pragma: no cover
    POB_SKIP = f"diagnóstico do motor falhou: {exc}"

RING = {"name": "Prismatic Ring", "type": "Ring", "level": 30, "tags": frozenset({"ring", "default"}), "socket_limit": None}


def life(level, lo, hi, group="IncreasedLife", kind="Prefix"):
    return {"id": f"life{lo}", "type": kind, "lines": (f"+({lo}-{hi}) to maximum Life",), "level": level, "group": group,
            "tags": frozenset({"life"})}


POOL = [life(1, 10, 19), life(54, 100, 119), life(60, 120, 149),
        {"id": "fire", "type": "Suffix", "lines": ("+(41-45)% to Fire Resistance",), "level": 82, "group": "FireResistance", "tags": frozenset()},
        {"id": "fire1", "type": "Suffix", "lines": ("+(6-10)% to Fire Resistance",), "level": 1, "group": "FireResistance", "tags": frozenset()},
        {"id": "cold", "type": "Suffix", "lines": ("+(6-10)% to Cold Resistance",), "level": 1, "group": "ColdResistance", "tags": frozenset()},
        {"id": "light", "type": "Suffix", "lines": ("+(6-10)% to Lightning Resistance",), "level": 1, "group": "LightningResistance", "tags": frozenset()},
        {"id": "chaos", "type": "Suffix", "lines": ("+(4-7)% to Chaos Resistance",), "level": 1, "group": "ChaosResistance", "tags": frozenset()},
        {"id": "mana", "type": "Prefix", "lines": ("+(10-14) to maximum Mana",), "level": 1, "group": "IncreasedMana", "tags": frozenset()}]

USUAL = {i + 1: req for i, req in enumerate([0, 3, 6, 10, 14, 18, 22, 26, 31, 36, 41, 46, 52, 58, 64, 66, 72, 78, 84, 90])}
GEMS = {
    "Wolf Pack": {"support": False, "levels": USUAL, "tier": 8, "tags": frozenset({"minion", "companion"})},
    "Explosive Spear": {"support": False, "levels": USUAL, "tier": 1, "tags": frozenset({"attack", "fire"})},
    "Despair": {"support": False, "levels": USUAL, "tier": 1, "tags": frozenset({"curse", "spell"})},
    "Enfeeble": {"support": False, "levels": USUAL, "tier": 1, "tags": frozenset({"curse", "spell"})},
    "Sniper's Mark": {"support": False, "levels": USUAL, "tier": 1, "tags": frozenset({"mark"})},
    "Wild Protector": {"support": False, "levels": USUAL, "tier": 0, "tags": frozenset({"minion"})},
    "Uul-Netol's Embrace": {"support": True, "lineage": True, "levels": {1: 0}, "tags": frozenset({"support"})},
    "Zarokh's Refrain": {"support": True, "lineage": True, "levels": {1: 0}, "tags": frozenset({"support"}),
                         "families": frozenset({"Spell Echo"})},
    "Spell Echo": {"support": True, "levels": {1: 0}, "tags": frozenset({"support"}), "families": frozenset({"Spell Echo"})},
    **{s: {"support": True, "levels": {1: 0}, "tags": frozenset({"support"})}
       for s in ("Feeding Frenzy I", "Hulking Minions", "Muster", "Minion Mastery")},
    # tier = crafting_level do RePoE (nível da gema bruta que corta o support)
    **{s: {"support": True, "levels": {1: 0}, "tier": t, "tags": frozenset({"support"})}
       for s, t in (("Rapid Attacks II", 4), ("Heavy Swing", 4), ("Impale", 4), ("Fire Attunement", 1), ("Impact Shockwave", 1),
                    ("Magnified Area I", 1), ("Concentrated Area", 1), ("Efficiency I", 1), ("Fist of War I", 1), ("Brutality I", 1), ("Rage I", 1))},
    **{s: {"support": False, "levels": USUAL, "tier": t, "tags": frozenset({"attack"})}
       for s, t in (("Boneshatter", 1), ("Shield Wall", 7), ("Sunder", 9))},
}
gem_of = lambda n: GEMS.get(n, {})


def item(explicits, ilvl=60, rarity="RARE", implicits=()):
    return {"rarity": rarity, "name": "Teste", "base": "Prismatic Ring", "item_level": ilvl, "level_req": None,
            "implicits": list(implicits), "explicits": list(explicits), "especiais": []}


def build_xml(level=70, gems=(), items="", slots="", config='<Input name="resistancePenalty" number="-60"/>', nodes="1"):
    skills = "".join(f'<Skill enabled="true"{" source=" + chr(34) + src + chr(34) if src else ""}>' +
                     "".join(f'<Gem nameSpec="{n}" level="{l}" enabled="true"/>' for n, l in group) + "</Skill>"
                     for src, group in gems)
    return (f'<PathOfBuilding2><Build level="{level}" className="Huntress" ascendClassName="Spirit Walker"/>'
            f'<Tree activeSpec="1"><Spec nodes="{nodes}"/></Tree>'
            f'<Skills activeSkillSet="1"><SkillSet id="1">{skills}</SkillSet></Skills>'
            f'<Items activeItemSet="1">{items}<ItemSet id="1">{slots}</ItemSet></Items>'
            f'<Config activeConfigSet="1"><ConfigSet id="1">{config}</ConfigSet></Config></PathOfBuilding2>')


GOOD = {"FireResist": 75, "ColdResist": 75, "LightningResist": 75, "Life": 4000, "CombinedDPS": 100, "TotalEHP": 400,
        "Spirit": 100, "SpiritUnreserved": 40}
TREE = {1: {"kind": "ClassStart", "name": "RANGER"}}


def verdict(xml, stats=None, trilha=None, bases=None, tree=TREE, allocated=(1,), minion=None):
    return judge.judge_stage(xml, {"stats": {**GOOD, **(stats or {})}, "tree": tree, "allocated": list(allocated), "minion": minion},
                             trilha=trilha, gem_of=gem_of, bases=bases or {}, pool_of=lambda b: POOL)


class ItemRules(unittest.TestCase):
    def test_tier_within_item_level_passes(self):
        self.assertEqual(judge.check_item(item(["+119 to maximum Life", "+8% to Fire Resistance"]), RING, POOL), [])

    def test_value_above_tier_for_item_level_fails(self):
        fails = judge.check_item(item(["+149 to maximum Life"], ilvl=55), RING, POOL)
        self.assertEqual([f["regra"] for f in fails], ["gear: tier"])
        self.assertIn("exige item level 60", fails[0]["motivo"])
        self.assertIn("teto no ilvl 55 é 119", fails[0]["motivo"])

    def test_unknown_line_and_too_many_suffixes_fail(self):
        self.assertEqual([f["regra"] for f in judge.check_item(item(["+2 to Level of all Awesome Skills"]), RING, POOL)], ["gear: mod"])
        lines = ["+8% to Fire Resistance", "+8% to Cold Resistance", "+8% to Lightning Resistance", "+5% to Chaos Resistance"]
        self.assertEqual([f["regra"] for f in judge.check_item(item(lines), RING, POOL)], ["gear: afixos"])
        self.assertEqual(judge.check_item(item(lines[:3]), RING, POOL), [])

    def test_magic_item_allows_one_prefix_and_one_suffix(self):
        self.assertEqual(judge.check_item(item(["+119 to maximum Life", "+8% to Fire Resistance"], rarity="MAGIC"), RING, POOL), [])
        fails = judge.check_item(item(["+119 to maximum Life", "+12 to maximum Mana"], rarity="MAGIC"), RING, POOL)
        self.assertEqual([f["regra"] for f in fails], ["gear: afixos"])

    def test_parse_item_keeps_runes_out_of_explicits(self):
        parsed = judge.parse_item("Rarity: RARE\nPeito\nTournament Mail\nItem Level: 82\nQuality: 20\nSockets: S S\n"
                                  "Rune: Desert Rune\nRune: None\nLevelReq: 65\nImplicits: 1\n{rune}+12% to Fire Resistance\n"
                                  "+205 to maximum Life\n{desecrated}+20% to Chaos Resistance\nGrants Skill: Level 20 Cackling Companions")
        self.assertEqual((parsed["base"], parsed["item_level"], parsed["level_req"], parsed["rune_sockets"]), ("Tournament Mail", 82, 65, 2))
        self.assertEqual(parsed["runes"], ["Desert Rune", "None"])
        self.assertEqual(parsed["implicits"], ["+12% to Fire Resistance"])
        self.assertEqual(parsed["explicits"], ["+205 to maximum Life", "Grants Skill: Level 20 Cackling Companions"])
        self.assertEqual(parsed["especiais"], ["+20% to Chaos Resistance"])
        self.assertEqual(parsed["grants"], ["Cackling Companions"])


class TablesAndRecords(unittest.TestCase):
    def test_ascendancy_points_by_ascension(self):
        self.assertEqual([judge.ascendancy_points(l) for l in (15, 21, 22, 37, 38, 59, 60, 75, 90)], [0, 0, 2, 2, 4, 4, 6, 8, 8])

    def test_targets_and_item_level(self):
        self.assertEqual(judge.meta_for(15)["resistencia"], 0)
        self.assertEqual(judge.meta_for(51)["resistencia"], 0)  # campanha não cobra resistência (autor, 2026-11-05)
        self.assertEqual([judge.campaign_gear(l) for l in (1, 15, 16, 33, 46, 64)], [(3, 1), (3, 1), (5, 1), (10, 1), (10, 2), (10, 2)])
        self.assertEqual(judge.meta_for(65), {"desde": 65, "resistencia": 75, "vida_es": 2500})
        self.assertEqual([judge.meta_for(l)["vida_es"] for l in (1, 15, 30, 45, 60, 80)], [200, 300, 650, 1200, 1600, 3200])  # PoE 2 (2026-11-08)
        self.assertEqual(judge.max_item_level(30), 32)
        self.assertEqual(judge.max_item_level(90), 82)

    def test_mana_rhythm_for_duration_dots(self):
        hit = {"ManaCost": 60, "Speed": 2.0, "Duration": 2.0, "TotalDPS": 1000, "TotalDot": 0, "ManaPerSecondCost": 120}
        self.assertEqual(judge.mana_per_second(hit), 120)
        dot = {**hit, "TotalDPS": 0, "TotalDot": 1000}
        self.assertEqual(judge.mana_per_second(dot), 30)
        self.assertIsNone(judge.mana_per_second({"ManaCost": 0}))  # minion persistente: sem custo por uso

    def test_mana_of_totem_skill_uses_cast_rate_not_placement(self):
        # L75 do Oracle Spell Totem Arc: o PoB dava 99 x 3,58 colocações/s = 354,75; o totem lança 1,28 Arc/s
        st = {"ManaCost": 99, "Speed": 1.28, "TotemPlacementSpeed": 3.58, "ManaPerSecondCost": 354.75, "TotalDPS": 16225}
        self.assertAlmostEqual(judge.mana_per_second(st), 126.72)
        self.assertIn("totem", judge.mana_rhythm(st))

    def test_anchor_record_is_required_with_two_alternatives_and_track(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertFalse(judge.check_anchor(Path(tmp))["ok"])
            path = Path(tmp) / judge.ANCHOR_FILE
            path.write_text("# Skill\nWolf Pack\n# Por que\nx\n# Alternativas\n- Explosive Spear: menos\n# Evidência\nlab\n", encoding="utf-8")
            self.assertIn("1 alternativa", judge.check_anchor(Path(tmp))["motivo"])
            path.write_text(path.read_text(encoding="utf-8").replace("menos", "menos\n- Glacial Lance: x"), encoding="utf-8")
            self.assertIn("Vetores testados lista 0", judge.check_anchor(Path(tmp))["motivo"])
            # vetores testados (josiahyeet, 2026-12-06): um por candidata, cada um com estado
            path.write_text(path.read_text(encoding="utf-8") + "# Vetores testados\n- Multishot (projétil): funciona\n- Fork (projétil): talvez\n", encoding="utf-8")
            self.assertIn("sem estado", judge.check_anchor(Path(tmp))["motivo"])
            path.write_text(path.read_text(encoding="utf-8").replace("talvez", "NÃO funciona, caltrops não forka"), encoding="utf-8")
            self.assertIn("Trilha", judge.check_anchor(Path(tmp))["motivo"])
            path.write_text(path.read_text(encoding="utf-8").replace("Wolf Pack\n", "Wolf Pack\nTrilha: desbalanceada\n"), encoding="utf-8")
            # defesa vem por último (autor, 2026-12-07): sem ela o registro passa com aviso
            res = judge.check_anchor(Path(tmp))
            self.assertTrue(res["ok"])
            self.assertIn("Defesa vazia", res["avisos"][0])
            path.write_text(path.read_text(encoding="utf-8") + "# Defesa\nES e evasão.\n", encoding="utf-8")
            self.assertIn("sem justificativa", judge.check_anchor(Path(tmp))["avisos"][0])
            path.write_text(path.read_text(encoding="utf-8").replace("ES e evasão.", "ES e evasão, porque os nós de poison ficam no lado Shadow."), encoding="utf-8")
            res = judge.check_anchor(Path(tmp))
            self.assertEqual(len(res["avisos"]), 3)  # premissa, portão e lacunas
            self.assertIn("sem a seção Premissa", res["avisos"][0])  # premissa (josiahyeet, 2026-12-08): só avisa
            self.assertTrue(res["ok"])
            path.write_text(path.read_text(encoding="utf-8") + "# Premissa\n- Dano: poison do hit\n- Jogabilidade: 1 botão\n", encoding="utf-8")
            path.write_text(path.read_text(encoding="utf-8").replace(
                "# Vetores testados\n", "# Vetores testados\n- Gem Studded (cor): enchimento, cor para a ascendência\n"
                                        "- Added Fire (ignite): atrapalha, quebra a interação\n"), encoding="utf-8")
            res = judge.check_anchor(Path(tmp))
            self.assertEqual(len(res["avisos"]), 2)  # portão e lacunas (autor, 2026-12-09): só avisam
            self.assertIn("sem a seção Portão", res["avisos"][0])
            self.assertTrue(res["ok"])
            path.write_text(path.read_text(encoding="utf-8") + "# Portão\nIgnite acima de 2 s.\n# Lacunas\n- sem dano base\n", encoding="utf-8")
            self.assertIn("sem a peça que resolve: sem dano base", judge.check_anchor(Path(tmp))["avisos"][0])
            path.write_text(path.read_text(encoding="utf-8").replace("- sem dano base", "- sem dano base: Brutus' Lead Sprinkler"), encoding="utf-8")
            res = judge.check_anchor(Path(tmp))
            self.assertEqual(res["avisos"], [])
            self.assertEqual(res["lacunas"], 1)
            self.assertIn("2 s", res["portao"])
            self.assertIn("1 botão", res["premissa"])
            self.assertEqual(res["trilha"], "desbalanceada")
            self.assertEqual(res["vetores"], {"funciona": 1, "nao funciona": 1, "enchimento": 1, "atrapalha": 1})
            self.assertTrue(res["ok"])
        self.assertIsNone(judge.check_anchor(None)["ok"])

    def test_declared_points(self):
        md = "## L15\n\nPontos: 16 de 18 disponíveis.\n\n## L30 respec - troca\n\nPontos: 35 de 37 disponíveis.\n"
        self.assertEqual(judge.declared_stages(md), {"L15": {"pontos": 16, "portao": None}, "L30 respec - troca": {"pontos": 35, "portao": None}})


class StageRules(unittest.TestCase):
    def test_supports_per_track_and_lineage(self):
        five = [("Wolf Pack", 16), ("Feeding Frenzy I", 1), ("Uul-Netol's Embrace", 1), ("Rapid Attacks II", 1), ("Hulking Minions", 1), ("Muster", 1)]
        xml = build_xml(level=70, gems=[(None, five)])
        starter = verdict(xml, trilha="starter")
        rules = [f["motivo"] for f in starter["reprovas"]]
        self.assertTrue(any("5 supports no L70; na trilha starter o degrau fecha em 4" in m for m in rules))
        self.assertTrue(any("Uul-Netol's Embrace é support lineage" in m for m in rules))
        self.assertTrue(verdict(xml, trilha="desbalanceada")["aprovada"])
        six = build_xml(level=70, gems=[(None, five + [("Heavy Swing", 1)])])
        self.assertTrue(any("o jogo permite 5" in f["motivo"] for f in verdict(six, trilha="desbalanceada")["reprovas"]))
        twice = build_xml(level=70, gems=[(None, [("Wolf Pack", 16), ("Uul-Netol's Embrace", 1)]),
                                          (None, [("Explosive Spear", 16), ("Uul-Netol's Embrace", 1)])])
        self.assertTrue(any("lineage é um só por personagem" in f["motivo"] for f in verdict(twice, trilha="desbalanceada")["reprovas"]))

    def test_campaign_sockets_and_support_gem_budget(self):
        # Ato 1: 2 encaixes por gem; o 3º reprova antes do Lesser Jeweller's Orb (L33); 4º reprova em toda a campanha
        pen = lambda n: f'<Input name="resistancePenalty" number="{n}"/>'
        three = build_xml(level=15, config=pen(0), gems=[(None, [("Boneshatter", 5), ("Fire Attunement", 1), ("Impact Shockwave", 1), ("Magnified Area I", 1)])])
        rules = [f["motivo"] for f in verdict(three, trilha="starter")["reprovas"]]
        self.assertTrue(any("3 supports no L15; na campanha a gem tem 2 soquetes" in m for m in rules), rules)
        # L33: um grupo com 3 passa (um Lesser Jeweller's garantido); dois grupos com 3 avisam
        ok = build_xml(level=33, config=pen(-20), gems=[(None, [("Shield Wall", 9), ("Fire Attunement", 1), ("Concentrated Area", 1), ("Efficiency I", 1)])])
        v = verdict(ok, trilha="starter")
        self.assertFalse([f for f in v["reprovas"] if f["regra"] == "supports"], v["reprovas"])
        two = build_xml(level=33, config=pen(-20), gems=[(None, [("Shield Wall", 9), ("Fire Attunement", 1), ("Concentrated Area", 1), ("Efficiency I", 1)]),
                                        (None, [("Sunder", 9), ("Fist of War I", 1), ("Brutality I", 1), ("Rage I", 1)])])
        v = verdict(two, trilha="starter")
        self.assertTrue(any("2 skills com 3 supports no L33" in a for a in v["avisos"]), v["avisos"])
        # tier do support acima da gema bruta garantida: Heavy Swing (tier 4) no L22 reprova; no L46 passa (duas gemas nível 4)
        hs = build_xml(level=22, config=pen(-10), gems=[(None, [("Shield Wall", 7), ("Heavy Swing", 1), ("Fire Attunement", 1)])])
        rules = [f["motivo"] for f in verdict(hs, trilha="starter")["reprovas"]]
        self.assertTrue(any("sem gema bruta garantida até o L22" in m and "Heavy Swing (tier 4)" in m for m in rules), rules)
        hs46 = build_xml(level=46, config=pen(-30), gems=[(None, [("Shield Wall", 12), ("Heavy Swing", 1), ("Fire Attunement", 1)])])
        self.assertFalse([f for f in verdict(hs46, trilha="starter")["reprovas"] if "gema bruta" in f["motivo"]])
        self.assertEqual(judge.support_gems_missing([("Heavy Swing", 4), ("Rapid Attacks II", 4), ("Impale", 4)], 46), ["Impale (tier 4)"])

    def test_support_family_conflict(self):
        same = build_xml(level=70, gems=[(None, [("Explosive Spear", 16), ("Zarokh's Refrain", 1), ("Spell Echo", 1)])])
        rules = [f["motivo"] for f in verdict(same, trilha="desbalanceada")["reprovas"]]
        self.assertTrue(any("Spell Echo e Zarokh's Refrain são da mesma família (Spell Echo)" in m for m in rules))
        apart = build_xml(level=70, gems=[(None, [("Explosive Spear", 16), ("Zarokh's Refrain", 1)]),
                                          (None, [("Wolf Pack", 16), ("Spell Echo", 1)])])
        self.assertFalse(any("mesma família" in f["motivo"] for f in verdict(apart, trilha="desbalanceada")["reprovas"]))

    def test_skill_tier_and_gem_level(self):
        early = verdict(build_xml(level=20, gems=[(None, [("Wolf Pack", 6)])], config='<Input name="resistancePenalty" number="-10"/>'),
                        stats={"Life": 600})
        self.assertTrue(any("tier 8" in f["motivo"] for f in early["reprovas"] if f["regra"] == "gem"))
        self.assertFalse([f for f in verdict(build_xml(level=20, config='<Input name="resistancePenalty" number="-10"/>'),
                                             stats={"FireResist": -20})["reprovas"] if f["regra"] == "resistência"])
        # resistência não reprova (autor, 2026-12-07): avisa quanto falta
        maps = verdict(build_xml(level=70), stats={"FireResist": 40})
        self.assertFalse([f for f in maps["reprovas"] if f["regra"] == "resistência"])
        self.assertTrue(any("Fire 40% (faltam 35)" in a for a in maps["avisos"]))
        low = verdict(build_xml(level=70, gems=[(None, [("Wolf Pack", 5)])]))
        self.assertTrue(any("abaixo do tier 8" in f["motivo"] for f in low["reprovas"]))
        high = verdict(build_xml(level=70, gems=[(None, [("Wolf Pack", 18)])]))
        self.assertTrue(any("Wolf Pack nível 18 exige personagem nível 78" in f["motivo"] for f in high["reprovas"]))
        granted = verdict(build_xml(level=70, gems=[("Tree:62743", [("Wild Protector", 20)])]))
        self.assertFalse([f for f in granted["reprovas"] if f["regra"] == "gem"])  # nível da skill concedida vem do nó

    def test_spirit_uniques_league_bases_and_swap_grants(self):
        hysseg = ('<Item id="1">Rarity: UNIQUE\nHysseg\'s Claw\nFamilial Talisman\nItem Level: 82\nImplicits: 1\n'
                  'Minions deal 50% increased Damage\nGrants Skill: Level 20 Cackling Companions\n100% increased Physical Damage\n</Item>')
        club = '<Item id="2">Rarity: RARE\nMaca\nRunemastered Studded Greatclub\nItem Level: 82\nImplicits: 0\n</Item>'
        slots = '<Slot name="Weapon 1" itemId="2"/><Slot name="Weapon 1 Swap" itemId="1"/>'
        bases = {"Runemastered Studded Greatclub": {"name": "Runemastered Studded Greatclub", "level": 55, "liga": True, "oculta": True,
                                                    "tags": frozenset({"mace"}), "socket_limit": 3}}
        xml = build_xml(level=90, items=hysseg + club, slots=slots)
        starter = verdict(xml, trilha="starter", bases=bases)
        degrau = [f["motivo"] for f in starter["reprovas"] if f["regra"] == "gear: degrau"]
        self.assertTrue(any("Hysseg's Claw é unique" in m for m in degrau))
        self.assertTrue(any("é de liga" in m for m in degrau))
        broken = verdict(xml, trilha="desbalanceada", bases=bases)
        self.assertFalse([f for f in broken["reprovas"] if f["regra"] == "gear: degrau"])
        self.assertTrue(any("segundo conjunto de armas" in a and "Cackling Companions" in a for a in broken["avisos"]))
        self.assertTrue(any("é de liga" in a and "VERIFY" in a for a in broken["avisos"]))
        over = verdict(build_xml(level=90), stats={"SpiritUnreserved": -12})
        self.assertIn("spirit", [f["regra"] for f in over["reprovas"]])

    def test_stage_rules_without_engine(self):
        xml = build_xml(level=30, nodes="1,2,3,4,5",
                        gems=[(None, [("Despair", 8)]), (None, [("Enfeeble", 8)]), (None, [("Sniper's Mark", 8)]),
                              (None, [("Explosive Spear", 8)])],
                        config='<Input name="resistancePenalty" number="-60"/><Input name="usePowerCharges" boolean="true"/>')
        xml = xml.replace('<Spec nodes="1,2,3,4,5"/>', '<Spec nodes="1,2,3,4,5"><Sockets><Socket nodeId="5" itemId="0"/></Sockets></Spec>')
        tree = {1: {"kind": "ClassStart", "name": "RANGER"}, 2: {"kind": "Normal", "name": "Dex"},
                3: {"kind": "Notable", "name": "The Catha's Balance", "ascendancy": "Spirit Walker"},
                4: {"kind": "Notable", "name": "Idolatry", "ascendancy": "Spirit Walker"}, 5: {"kind": "Socket", "name": "Jewel Socket"}}
        stats = {"Int": 10, "ReqInt": 20, "ManaPerSecondCost": 50, "ManaRegenRecovery": 10, "ManaUnreserved": 5, "ManaCost": 20,
                 "EnemyCurseLimit": 1, "Life": 500}
        v = verdict(xml, stats=stats, tree=tree, allocated=[1, 2, 3, 4, 5])
        rules = sorted({f["regra"] for f in v["reprovas"]})
        self.assertFalse(v["aprovada"])
        for rule in ("atributos", "mana", "config", "maldições", "vida"):
            self.assertIn(rule, rules)
        self.assertNotIn("joia", rules)  # árvore não reprova (autor, 2026-12-07)
        self.assertTrue(any("soquete 5 alocado sem joia" in a for a in v["avisos"]))
        motivos = " ".join(f["motivo"] for f in v["reprovas"])
        self.assertIn("penalidade de resistência -60; a faixa do L30 é -10", motivos)
        self.assertIn("usePowerCharges ligado na config sem produtor", motivos)
        self.assertEqual(v["trilha"], "campanha")
        self.assertEqual(verdict(xml.replace('level="30"', 'level="21"'), stats=stats, tree=tree, allocated=[1, 2, 3, 4, 5])["medidas"]["ascendencia"], "2/0")
        self.assertEqual(v["nota"], 200.0)
        with self.assertRaises(ValueError):
            verdict(xml, trilha="hardcore")

    def test_minion_dps_is_the_score_when_the_player_deals_none(self):
        v = verdict(build_xml(level=90), stats={"CombinedDPS": 0, "TotalEHP": 400}, minion={"TotalDPS": 100})
        self.assertEqual((v["medidas"]["DPS_fonte"], v["nota"]), ("minion (um)", 200.0))


@unittest.skipIf(POB_SKIP, POB_SKIP)
class RealJudgeTests(unittest.TestCase):
    """Uma etapa montada no lab e julgada no motor: Int abaixo do exigido pelo Wolf Pack reprova."""

    @classmethod
    def tearDownClass(cls):
        from src.lab import service
        service.handle("close", {})

    def test_low_int_for_wolf_pack_is_rejected(self):
        from src.lab import service
        service.handle("open", {"from": "new", "class": "Huntress", "ascendancy": "Spirit Walker", "level": 70,
                                "weapon": "Hardwood Spear", "name": "juiz real"})
        service.handle("add_skill", {"gems": [["Wolf Pack", 16], ["Feeding Frenzy I", 1]]})
        with tempfile.TemporaryDirectory() as td:
            with mock.patch.object(service, "EXPORT_DIR", Path(td)):
                out = service.handle("export", {"name": "l70"})
                verdict = service.handle("judge", {"path": out["xml"], "trilha": "starter"})
        etapa = verdict["etapas"][0]
        self.assertFalse(etapa["aprovada"])
        self.assertTrue(any(r.startswith("atributos: Int") for r in etapa["reprovas"]))
        self.assertEqual(etapa["medidas"]["DPS_fonte"], "minion (um)")
        self.assertIn("pontos de passiva sem uso", " ".join(etapa["avisos"]))


if __name__ == "__main__":
    unittest.main()


class FreeAscendancyNode(unittest.TestCase):
    ASC_TREE = {**TREE, 62386: {"kind": "AscendClassStart", "name": "Master at Arms", "ascendancy": "Master at Arms"},
                34463: {"kind": "Normal", "name": "Passive Points", "ascendancy": "Master at Arms"},
                50042: {"kind": "Notable", "name": "Manifold Master", "ascendancy": "Master at Arms"},
                32805: {"kind": "Notable", "name": "Weapon Mastery: Ruin", "ascendancy": "Master at Arms"}}

    def test_pob_count_decides_the_ascendancy_points(self):
        # L22: 3 nós de ascendência alocados, mas o PoB conta 2 (a Weapon Mastery do Manifold Master é grátis).
        xml = build_xml(level=22, config="")
        facts = {"stats": {**GOOD, "Life": 500}, "tree": self.ASC_TREE, "allocated": [1, 62386, 34463, 50042, 32805], "minion": None}
        with_count = judge.judge_stage(xml, {**facts, "pontos_ascendencia": 2}, gem_of=gem_of, bases={}, pool_of=lambda b: POOL)
        self.assertNotIn("ascendência", [f["regra"] for f in with_count["reprovas"]])
        self.assertEqual(with_count["medidas"]["ascendencia"], "2/2")
        without = judge.judge_stage(xml, facts, gem_of=gem_of, bases={}, pool_of=lambda b: POOL)
        self.assertIn("ascendência", [f["regra"] for f in without["reprovas"]])  # sem a medida do PoB, conta os nós
