"""Gera os casos de gabarito da parte Buffs (`oracle/cases/45-buffs-*.json`).

Uso: python calc/tools/buffs/make_cases.py
Cada caso é uma build mínima: a skill principal (grupo 1) e as outras skills da build, que só existem para o motor
pela parte Buffs. O gabarito é medido pelo `oracle/parity.py` no PoB do Finder.
"""
import json
from pathlib import Path

CASES = Path(__file__).resolve().parents[2] / "oracle" / "cases"

RES = ["Spirit", "SpiritReserved", "SpiritUnreserved", "LifeReserved", "LifeUnreserved", "LifeUnreservedPercent",
       "ManaReserved", "ManaUnreserved", "ManaUnreservedPercent"]
ELE = ["FireResist", "ColdResist", "LightningResist", "ChaosResist"]
HIT = ["AverageHit", "AverageDamage", "TotalDPS", "Speed", "CritChance"]
EHP = ["TotalEHP", "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "LightningMaximumHitTaken"]


def g(*gems):
    return {"gems": [{"name": n, "level": l, "quality": q} for n, l, q in gems]}


def spirit(n):
    """Spirit por modificador direto (motor) e por customMods (PoB)."""
    return [{"stat": "Spirit", "kind": "base", "value": n, "source": "Custom"}], f"+{n} to Spirit"


def case(name, nota, cls, level, skills, fields, mods=None, custom=None, config=None, items=None, ascendancy=None,
         passives=None, **extra):
    build = {"class": cls, "level": level, "skills": skills}
    if ascendancy:
        build["ascendancy"] = ascendancy
    if passives:
        build["passives"] = passives
    cfg = dict(config or {})
    if mods:
        build["mods"] = mods
    if custom:
        cfg["customMods"] = custom
    if cfg:
        build["config"] = cfg
    if items:
        build["items"] = items
    out = {"name": name, "nota": nota, "build": build, "fields": fields}
    out.update(extra)
    return out


ARC = g(("Arc", 10, 0))
NORMAL = {"enemyIsBoss": "None"}
m200, c200 = spirit(200)

auras = [
    case("buffs-purity-tres-sorceress-l60", "Arc + Purity of Fire/Ice/Lightning nível 10 (auras de item: não reservam Spirit); resistências e EHP com skills na build",
         "Sorceress", 60, [ARC, g(("Purity of Fire", 10, 0)), g(("Purity of Ice", 10, 0)), g(("Purity of Lightning", 10, 0))],
         ELE + RES + HIT + EHP),
    case("buffs-purity-qualidade-nivel20", "Purity of Lightning nível 20 com 20% de qualidade (0,4 de resistência por ponto) e a mesma aura nível 5 em outro grupo: vale a maior",
         "Witch", 80, [ARC, g(("Purity of Lightning", 20, 20)), g(("Purity of Lightning", 5, 0))], ELE + RES),
    case("buffs-heralds-tres-monk-l60", "Herald of Ash/Ice/Thunder nível 10: 30 de Spirit cada, com 200 de Spirit por mod direto",
         "Monk", 60, [ARC, g(("Herald of Ash", 10, 0)), g(("Herald of Ice", 10, 0)), g(("Herald of Thunder", 10, 0))],
         RES + HIT, mods=m200, custom=c200),
    case("buffs-heralds-sem-spirit", "três Heralds sem Spirit: o PoB aplica assim mesmo e SpiritUnreserved fica negativo",
         "Monk", 60, [ARC, g(("Herald of Ash", 10, 0)), g(("Herald of Ice", 10, 0)), g(("Herald of Thunder", 10, 0))], RES + HIT),
    case("buffs-archmage-arc-l70", "Archmage nível 12: 100 de Spirit e dano extra de lightning por 100 de Mana máxima em spells; o custo extra de Mana (tag PercentStat) não é modelado",
         "Sorceress", 70, [ARC, g(("Archmage", 12, 0))], RES + HIT + ["Mana"], mods=m200, custom=c200, config=NORMAL),
    case("buffs-persistentes-reserva", "Berserk, Time of Need, Grim Feast e Wind Dancer (sem stacks): só a reserva de Spirit (30 cada)",
         "Warrior", 60, [ARC, g(("Berserk", 10, 0)), g(("Time of Need", 10, 0)), g(("Grim Feast", 10, 0)), g(("Wind Dancer", 10, 0))],
         RES + ["Evasion", "Armour"], mods=m200, custom=c200),
    case("buffs-wind-dancer-3-stacks", "Wind Dancer nível 10 com 3 stacks na config: 10% more Evasion por stack (teto 3)",
         "Ranger", 60, [ARC, g(("Wind Dancer", 10, 0))], RES + ["Evasion", "EvadeChance"], mods=m200, custom=c200,
         config={"windDancerStacks": 3}),
    case("buffs-wind-dancer-5-stacks-teto", "Wind Dancer com 5 stacks na config: o teto da skill é 3",
         "Ranger", 60, [ARC, g(("Wind Dancer", 10, 0))], ["Evasion", "EvadeChance"], config={"windDancerStacks": 5}),
    case("buffs-vitality-em-time-of-need", "Time of Need + Vitality I (support que reserva 20 de Spirit a mais e dá regeneração de Life)",
         "Warrior", 60, [ARC, g(("Time of Need", 10, 0), ("Vitality I", 1, 0))], RES + ["LifeRegen", "LifeRegenPercent"],
         mods=m200, custom=c200),
]

curses = [
    case("buffs-elemental-weakness-arc", "Arc + Elemental Weakness nível 10 em outro grupo: -49 de resistência elemental no inimigo (normal, 0 de resistência)",
         "Sorceress", 60, [ARC, g(("Elemental Weakness", 10, 0))], HIT + ["EnemyCurseLimit", "EnemyMarkLimit", "LightningEffMult"], config=NORMAL),
    case("buffs-elemental-weakness-pinnacle", "o mesmo contra Pinnacle (50 de resistência; o PoB não reduz o efeito de curse em chefe no PoE 2)",
         "Sorceress", 60, [ARC, g(("Elemental Weakness", 10, 0))], HIT + ["LightningEffMult"]),
    case("buffs-blasphemy-elemental-weakness", "Blasphemy nível 10 com Elemental Weakness: curse como aura com 46% less efeito, 60 de Spirit",
         "Sorceress", 60, [ARC, g(("Blasphemy", 10, 0), ("Elemental Weakness", 10, 0))], HIT + RES + ["LightningEffMult"],
         mods=m200, custom=c200, config=NORMAL),
    case("buffs-blasphemy-heightened-curse", "Blasphemy + Elemental Weakness + Heightened Curse: 25% de efeito de curse e multiplicador de reserva 140% (84 de Spirit)",
         "Sorceress", 60, [ARC, g(("Blasphemy", 10, 0), ("Elemental Weakness", 10, 0), ("Heightened Curse", 1, 0))],
         HIT + RES + ["LightningEffMult"], mods=m200, custom=c200, config=NORMAL),
    case("buffs-duas-curses-limite-1", "Elemental Weakness e Vulnerability em grupos separados com limite de 1 curse: o PoB escolhe pela prioridade",
         "Sorceress", 60, [ARC, g(("Vulnerability", 10, 0)), g(("Elemental Weakness", 10, 0))], HIT + ["LightningEffMult"], config=NORMAL),
    case("buffs-freezing-mark-arc", "Arc + Freezing Mark nível 10: o PoB aplica o buff de dano extra de cold da mark",
         "Sorceress", 60, [ARC, g(("Freezing Mark", 10, 0))], HIT + ["EnemyMarkLimit"], config=NORMAL),
    case("buffs-snipers-mark-despair", "Sniper's Mark e Despair com Arc (chaos e crítico não mudam o Arc; conferem que nada estranho é aplicado)",
         "Sorceress", 60, [ARC, g(("Sniper's Mark", 10, 0)), g(("Despair", 10, 0))], HIT, config=NORMAL),
]

MAUL = [{"slot": "Weapon 1", "text": "Rarity: Normal\nFelled Greatclub\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}]
BONE = g(("Boneshatter", 8, 0))
DEF = ["Armour", "Evasion", "EnergyShield", "Life", "Mana", "LifeRegen"]
ATK = ["AverageDamage", "TotalDPS", "Speed", "CritChance", "HitChance"]
SCEPTRE = {"slot": "Weapon 1", "text": "Rarity: RARE\nBehemoth Breaker\nShrine Sceptre\nSpirit: 100\nItem Level: 79\nQuality: 20\nLevelReq: 26\nImplicits: 0\nGrants Skill: Level 18 Purity of Lightning\n+30 to Intelligence\n"}
BELT = {"slot": "Belt", "text": "Rarity: RARE\nOblivion Cord\nPlate Belt\nItem Level: 79\nImplicits: 0\nGrants Skill: Level 18 Purity of Lightning\n+60 to maximum Life\nGrants Skill: Purity of Lightning\n"}

mistos = [
    case("buffs-banners-plantados", "War Banner e Defiance Banner nível 10 com Banner Planted na config, Boneshatter numa maça branca",
         "Warrior", 30, [BONE, g(("War Banner", 10, 0)), g(("Defiance Banner", 10, 0))], ATK + DEF + RES,
         items=MAUL, config={"bannerPlanted": True, "enemyIsBoss": "None"}),
    case("buffs-banners-sem-config", "os mesmos banners sem Banner Planted: o buff tem condição e não entra",
         "Warrior", 30, [BONE, g(("War Banner", 10, 0)), g(("Defiance Banner", 10, 0))], ATK + DEF + RES,
         items=MAUL, config={"enemyIsBoss": "None"}),
    case("buffs-squire-skills-warrior-l90", "as skills de buff de oracle/builds/squire.xml num Warrior nu: Blasphemy 17 + Elemental Weakness 17 + Heightened Curse + Magnified Area II + Ritualistic Curse + Cold Mastery, Time of Need 12 + Cooldown Recovery II + Vitality I, Freezing Mark 18 com 4 supports; Boneshatter principal",
         "Warrior", 90,
         [g(("Boneshatter", 18, 0)),
          g(("Blasphemy", 17, 0), ("Elemental Weakness", 17, 0), ("Heightened Curse", 1, 0), ("Magnified Area II", 1, 0), ("Ritualistic Curse", 1, 0), ("Cold Mastery", 1, 0)),
          g(("Time of Need", 12, 0), ("Cooldown Recovery II", 1, 0), ("Vitality I", 1, 0)),
          g(("Freezing Mark", 18, 0), ("Eternal Mark", 1, 0), ("Charged Mark", 1, 0), ("Efficiency II", 1, 0), ("Prolonged Duration II", 1, 0))],
         ATK + RES + ELE + EHP + ["LifeRegen"], items=MAUL, mods=m200, custom=c200),
    case("buffs-item-purity-com-skill", "sceptre que concede Purity of Lightning nível 18 (o Int do item cobre a exigência da gem) com Arc no grupo 1: resistência, reserva e EHP",
         "Warrior", 90, [g(("Arc", 10, 0))], ELE + RES + EHP + ["Int"], items=[SCEPTRE]),
    case("buffs-item-purity-cinto-duas-linhas", "cinto com 'Level 18' e depois a linha sem nível: o PoB fica com a última (nível 1)",
         "Sorceress", 90, [ARC], ELE + RES, items=[BELT]),
    case("buffs-item-purity-sem-int", "o mesmo sceptre sem o Int no item num Warrior nível 20: o nível da skill concedida cai pelo nível e pelos atributos",
         "Warrior", 20, [], ELE + ["Spirit", "Int"],
         items=[{"slot": "Weapon 1", "text": SCEPTRE["text"].replace("+30 to Intelligence\n", "")}]),
    case("buffs-no-sorcery-ward-witchhunter", "Witchhunter com Obsessive Rituals (Grants Skill: Sorcery Ward) e Arc: skill concedida por nó de ascendência",
         "Mercenary", 60, [ARC], ELE + RES + HIT + ["EnergyShield", "Armour", "Evasion"], ascendancy="Witchhunter", passives=[38601, 61897]),
    case("buffs-no-pyromantic-pact-infernalist", "Infernalist com Pyromantic Pact (Grants Skill) e Arc: o dano extra de fire por Mana entra; o custo extra de Mana (tag PercentStat) não é modelado e ManaCost fica fora dos campos",
         "Witch", 60, [ARC], ELE + RES + HIT, ascendancy="Infernalist", passives=[34419, 24135], config=NORMAL),
    case("buffs-no-virtuous-barrier-gemling", "Gemling Legionnaire com Essence of Virtue (Grants Skill: Virtuous Barrier) e Arc; a Life do nó (parte Árvore) não fecha e fica fora dos campos",
         "Mercenary", 60, [ARC], ELE + ["Spirit", "SpiritReserved", "SpiritUnreserved", "ManaUnreserved"] + HIT + ["EnergyShield"], ascendancy="Gemling Legionnaire", passives=[11641, 34882]),
    case("buffs-no-herald-of-chayula", "Acolyte of Chayula com Herald of the Dreamer (Grants Skill: Herald of Chayula) e Arc",
         "Monk", 60, [ARC], ELE + RES + HIT, ascendancy="Acolyte of Chayula", passives=[34817, 32771]),
]

for name, cases in (("45-buffs-auras.json", auras), ("45-buffs-curses.json", curses), ("45-buffs-mistos.json", mistos)):
    (CASES / name).write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(name, len(cases))
