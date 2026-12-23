"""Gera os casos de gabarito da parte Buffs 2 (`oracle/cases/48-buffs2-*.json`): warcries e ataques Empowered,
Warcry Power, Valour do banner, Arcane Surge, Blind e regeneração de Rage.

Uso: python calc/tools/buffs/make_cases2.py
O gabarito é medido pelo `oracle/parity.py` no PoB do Finder. Modificador que não vem de skill entra dos dois lados:
`build.mods` no motor e a linha do jogo em `config.customMods` no PoB (a tradução de cada linha foi conferida no
`Data/ModCache.lua` do PoB 0.27.0).
"""
import json
from pathlib import Path

CASES = Path(__file__).resolve().parents[2] / "oracle" / "cases"

MAUL = [{"slot": "Weapon 1", "text": "Rarity: Normal\nFelled Greatclub\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}]
ATK = ["AverageDamage", "TotalDPS", "Speed", "HitChance", "CombinedDPS"]
WAR = ["WarcryPower", "GlobalWarcryUptimeRatio", "ExertedAttackUptimeRatio", "OffensiveWarcryEffect", "AilmentWarcryEffect"]
INF = ["InfernalCryDuration", "InfernalCryCooldown", "InfernalCryCastTime", "InfernalEmpoweredCount", "InfernalCryUptimeRatio",
       "ExertedAttackAvgDmg", "ExertedAttackHitEffect", "ExertedAttackMaxHitEffect"]
RAGE = ["Rage", "MaximumRage", "RageRegen", "RageRegenInc", "RageDegen", "RageRecovery", "RageRegenRecovery", "RageRegenPercent",
        "InherentRageLoss"]


def g(*gems):
    return {"gems": [{"name": n, "level": l, "quality": q} for n, l, q in gems]}


def m(stat, kind, value, **extra):
    return dict({"stat": stat, "kind": kind, "value": value, "source": "Custom"}, **extra)


# linha do jogo -> modificadores do motor (ModCache.lua do PoB 0.27.0)
LINES = {
    "Empowered Attacks deal 30% increased Damage": [m("EmpoweredIncrease", "inc", 30, when=[{"mod_flag": "Attack"}, {"flag": "Empowered"}])],
    "Warcries Empower an additional Attack": [m("ExtraEmpoweredAttacks", "base", 1)],
    "25% increased Warcry Speed": [m("WarcrySpeed", "inc", 25, when=[{"keyword": "Warcry"}])],
    "Warcries have a minimum of 10 Power": [m("MinimumWarcryPower", "base", 10)],
    "15% increased effect of Arcane Surge on you": [m("ArcaneSurgeEffect", "inc", 15)],
    "10% increased Blind Effect": [m("BlindEffect", "inc", 10, target="enemy")],
    "Regenerate 6% of your maximum Rage per second": [m("RageRegenPercent", "base", 6)],
    "Increases and Reductions to Mana Regeneration Rate also apply to Rage Regeneration Rate": [m("ManaRegenAppliesToRageRegen", "flag", 1)],
    "40% increased Mana Regeneration Rate": [m("ManaRegen", "inc", 40)],
    "No Inherent loss of Rage": [m("InherentRageLossIsPrevented", "flag", 1)],
    "Gain 5 Rage on Melee Hit": [m("Condition:CanGainRage", "flag", 1)],
}


def case(name, nota, cls, level, skills, fields, lines=(), config=None, items=MAUL, **extra):
    build = {"class": cls, "level": level, "skills": skills}
    cfg = dict(config or {})
    if lines:
        build["mods"] = [mod for line in lines for mod in LINES[line]]
        cfg["customMods"] = "\n".join(lines)
    if cfg:
        build["config"] = cfg
    if items:
        build["items"] = items
    out = {"name": name, "nota": nota, "build": build, "fields": fields}
    out.update(extra)
    return out


BONE = g(("Boneshatter", 10, 0))
INFERNAL = g(("Infernal Cry", 10, 0))
ARC = g(("Arc", 10, 0))

warcries = [
    case("buffs2-infernal-cry-pinnacle", "Boneshatter + Infernal Cry nível 10 contra Pinnacle (padrão): 20 de Warcry Power do chefe, 2 ataques Empowered, dano ganho como fogo vezes o uptime",
         "Warrior", 60, [BONE, INFERNAL], ATK + WAR + INF),
    case("buffs2-infernal-cry-normal", "o mesmo contra inimigo normal: sem Warcry Power não há ataque Empowered nem uptime (o PoB não escreve os campos ExertedAttack*)",
         "Warrior", 60, [BONE, INFERNAL], ATK + WAR + INF[:5], config={"enemyIsBoss": "None"}),
    case("buffs2-infernal-cry-power-50", "Warcry Power 50 na config (teto do Infernal Cry): 5 ataques Empowered",
         "Warrior", 60, [BONE, INFERNAL], ATK + WAR + INF, config={"multiplierWarcryPower": 50}),
    case("buffs2-infernal-cry-power-acima-do-teto", "Warcry Power 500: o teto de 50 da skill segura a conta",
         "Warrior", 60, [BONE, INFERNAL], ATK + WAR + INF, config={"multiplierWarcryPower": 500}),
    case("buffs2-infernal-cry-empowered", "Empowered Attacks deal 30% increased Damage, um ataque Empowered a mais e Warcry Speed, com 'Is the skill Empowered?' ligado: o INC entra vezes o uptime",
         "Warrior", 60, [BONE, INFERNAL], ATK + WAR + INF,
         lines=["Empowered Attacks deal 30% increased Damage", "Warcries Empower an additional Attack", "25% increased Warcry Speed"],
         config={"conditionEmpowered": True}),
    case("buffs2-infernal-cry-empowered-sem-config", "as mesmas linhas sem a condição Empowered ligada: o PoB não soma o INC dos ataques Empowered",
         "Warrior", 60, [BONE, INFERNAL], ATK + WAR + INF,
         lines=["Empowered Attacks deal 30% increased Damage", "Warcries Empower an additional Attack"]),
    case("buffs2-infernal-cry-poder-minimo", "inimigo normal com 'Warcries have a minimum of 10 Power': 1 ataque Empowered; WarcryPower da saída continua 0 (o PoB não põe o mínimo nesse campo)",
         "Warrior", 60, [BONE, INFERNAL], ATK + WAR + INF, lines=["Warcries have a minimum of 10 Power"], config={"enemyIsBoss": "None"}),
    case("buffs2-infernal-cry-nivel-20", "Infernal Cry nível 20 com 20% de qualidade e Boneshatter nível 20",
         "Warrior", 90, [g(("Boneshatter", 20, 0)), g(("Infernal Cry", 20, 20))], ATK + WAR + INF),
    case("buffs2-infernal-cry-spell", "Arc + Infernal Cry: a skill principal não é Melee, o PoB não calcula uptime nem dá o fogo",
         "Sorceress", 60, [ARC, INFERNAL], ["AverageDamage", "TotalDPS", "Speed"] + WAR, items=None),
    case("buffs2-ancestral-cry", "Boneshatter (MeleeSingleTarget) + Ancestral Cry: o PoB calcula tempo e uptime, mas nenhum dado dá NumAncestralExerts (uptime 0)",
         "Warrior", 60, [BONE, g(("Ancestral Cry", 10, 0))],
         ATK + WAR + ["AncestralCryDuration", "AncestralCryCooldown", "AncestralCryCastTime", "AncestralExertsCount", "AncestralUpTimeRatio"]),
    case("buffs2-seismic-fortifying-cry", "Earthquake (Slam) + Seismic Cry + Fortifying Cry: tempos do Seismic Cry, uptime 0; o Fortifying Cry conta Power mas não tem WarcryPowerPer no PoB",
         "Warrior", 60, [g(("Earthquake", 10, 0)), g(("Seismic Cry", 10, 0)), g(("Fortifying Cry", 10, 0))],
         ["AverageDamage", "TotalDPS", "Speed"] + WAR + ["SeismicCryDuration", "SeismicCryCooldown", "SeismicCryCastTime", "SeismicExertsCount", "SeismicUpTimeRatio"]),
    case("buffs2-sem-warcry", "Boneshatter sozinho: os campos de warcry que o PoB escreve para toda skill",
         "Warrior", 60, [BONE], ATK + WAR + ["MaxOffensiveWarcryEffect", "TheoreticalOffensiveWarcryEffect", "TheoreticalMaxOffensiveWarcryEffect", "RallyingHitEffect"]),
]

DEF = ["Armour", "Evasion", "MovementSpeedMod"]
efeitos = [
    case("buffs2-banner-valour-30", "War Banner e Defiance Banner plantados com 30 de Valour na config: efeito da aura por Valour",
         "Warrior", 60, [BONE, g(("War Banner", 10, 0)), g(("Defiance Banner", 10, 0))], ATK + DEF,
         config={"bannerPlanted": True, "bannerValour": 30}),
    case("buffs2-banner-valour-acima-do-maximo", "Valour 80 na config: o máximo de base é 50",
         "Warrior", 60, [BONE, g(("War Banner", 10, 0)), g(("Defiance Banner", 10, 0))], ATK + DEF,
         config={"bannerPlanted": True, "bannerValour": 80}),
    case("buffs2-arcane-surge", "Arc com 'Do you have Arcane Surge?': 20% more regeneração de Mana e 15% de cast speed",
         "Sorceress", 60, [ARC], ["TotalDPS", "Speed", "ManaRegen", "ManaRegenRecovery", "LifeRegen"], config={"buffArcaneSurge": True}, items=None),
    case("buffs2-arcane-surge-efeito", "o mesmo com 15% increased effect of Arcane Surge on you",
         "Sorceress", 60, [ARC], ["TotalDPS", "Speed", "ManaRegen", "ManaRegenRecovery"], lines=["15% increased effect of Arcane Surge on you"],
         config={"buffArcaneSurge": True}, items=None),
    case("buffs2-arcane-surge-desligado", "a linha de efeito sem o buff: nada muda",
         "Sorceress", 60, [ARC], ["TotalDPS", "Speed", "ManaRegen"], lines=["15% increased effect of Arcane Surge on you"], items=None),
    case("buffs2-inimigo-cego", "inimigo Blinded na config: 20% less Evasion (chance de acerto do jogador) e 20% less Accuracy dele (evasão do jogador)",
         "Ranger", 60, [BONE], ["HitChance", "AverageDamage", "EvadeChance", "BlindEffectMod"], config={"conditionEnemyBlinded": True}),
    case("buffs2-inimigo-cego-efeito", "o mesmo com 10% increased Blind Effect (modificador do inimigo)",
         "Ranger", 60, [BONE], ["HitChance", "AverageDamage", "EvadeChance", "BlindEffectMod"], lines=["10% increased Blind Effect"],
         config={"conditionEnemyBlinded": True}),
    case("buffs2-jogador-cego", "jogador Blinded na config: 20% less Accuracy e Evasion",
         "Ranger", 60, [BONE], ["HitChance", "AverageDamage", "Evasion", "EvadeChance"], config={"conditionBlinded": True}),
    case("buffs2-rage-regen", "20 de Rage na config com regeneração de 6% (o PoB usa a Rage atual como pool), INC de regeneração de Mana copiado e sem perda inerente",
         "Warrior", 60, [BONE], ATK + RAGE + ["ManaRegen"],
         lines=["Gain 5 Rage on Melee Hit", "Regenerate 6% of your maximum Rage per second",
                "Increases and Reductions to Mana Regeneration Rate also apply to Rage Regeneration Rate", "40% increased Mana Regeneration Rate",
                "No Inherent loss of Rage"],
         config={"multiplierRage": 20}),
    case("buffs2-rage-sem-copia", "a mesma Rage sem a cópia do INC de Mana e com a perda inerente",
         "Warrior", 60, [BONE], ATK + RAGE,
         lines=["Gain 5 Rage on Melee Hit", "Regenerate 6% of your maximum Rage per second", "40% increased Mana Regeneration Rate"],
         config={"multiplierRage": 20}),
    case("buffs2-guard-config", "Guard de 500 pela config (guardAmount): o PoB 0.27.0 não tem skill nem nó com efeito Guard; o Guard entra pela config, por frasco ou por 'Also grants N Guard', e a conta é da parte Defesas",
         "Warrior", 60, [BONE], ["sharedGuardAbsorbRate", "sharedGuardAbsorb", "TotalEHP", "PhysicalMaximumHitTaken", "FireMaximumHitTaken"],
         config={"guardAmount": 500}),
    case("buffs2-sem-rage", "build sem Rage: os campos de regeneração de Rage saem zerados no PoB",
         "Warrior", 60, [BONE], ["RageRegen", "RageRegenInc", "RageDegen", "RageRecovery", "RageRegenRecovery", "RageRegenPercent"]),
]

for name, cases in (("48-buffs2-warcries.json", warcries), ("48-buffs2-efeitos.json", efeitos)):
    (CASES / name).write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(name, len(cases))
