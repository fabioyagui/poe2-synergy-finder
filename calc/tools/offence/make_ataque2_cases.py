"""Gera os casos de gabarito da parte Ataque 2 (`oracle/cases/42-ataque2-*.json`).

Uso: python calc/tools/offence/make_ataque2_cases.py
Cada caso: build mínima (classe, nível, arma branca com 20% de qualidade, grupos de gems), inimigo explícito na
config e as condições em `nota`. Os valores do PoB são medidos pelo `oracle/parity.py`.
"""
import json
from pathlib import Path

CASES = Path(__file__).resolve().parents[2] / "oracle" / "cases"
NORMAL = {"enemyIsBoss": "None"}


def weapon(base, slot="Weapon 1"):
    return {"slot": slot, "text": f"Rarity: Normal\n{base}\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}


def case(name, nota, cls, level, groups, fields, items=(), config=None, part=1, group=1, mods=None, ascendancy=None):
    cfg = dict(NORMAL, enemyLevel=level)
    cfg.update(config or {})
    build = {"class": cls, "level": level, "items": list(items),
             "skills": [{"gems": [{"name": n, "level": l, "quality": 0} for n, l in gems]} for gems in groups],
             "main": {"group": group, "part": part}, "config": cfg}
    if ascendancy:
        build["ascendancy"] = ascendancy
    if mods:
        build["mods"] = mods
    return {"name": name, "nota": nota, "build": build, "fields": fields}


HIT = ["Speed", "HitChance", "CritChance", "CritMultiplier", "AverageDamage", "TotalDPS", "TotalDotDPS", "CombinedDPS", "CombinedAvg"]
RATE = ["HitSpeed", "HitTime"]
IGNITE = ["IgniteChance", "IgniteDPS", "IgniteDamage", "IgniteDuration", "IgniteStackPotential", "WithIgniteDPS"]
COST = ["ManaCost", "LifeCost"]
SPEAR, STAFF, MACE, SHIELD, XBOW = "Hardwood Spear", "Gothic Quarterstaff", "Felled Greatclub", "Splintered Tower Shield", "Makeshift Crossbow"

escudo = [
    case("a2-shield-wall-branco", "Shield Wall nível 9 (shieldAttack: só a mão secundária, dano de setOffHand* + dano por 15 de armour do escudo), Wooden Club e Splintered Tower Shield brancos 20%; inimigo normal nível 33",
         "Warrior", 33, [[("Shield Wall", 9)]], HIT + COST, items=[weapon("Wooden Club"), weapon(SHIELD, "Weapon 2")]),
    case("a2-shield-wall-sem-escudo", "Shield Wall nível 9 sem escudo: o PoB desliga a skill (This skill requires a Shield); inimigo normal nível 33",
         "Warrior", 33, [[("Shield Wall", 9)]], ["CombinedDPS"], items=[weapon("Wooden Club")]),
]

TOTEM = ["TotemPlacementSpeed", "TotemPlacementTime", "ActiveTotemLimit", "TotemsSummoned", "TotemActionSpeed"]
SEAL = ["DpsMultiplier", "SealCooldown", "SealMax", "TimeMaxSeals"]
PER_SECOND = ["ManaPerSecondCost", "LifePerSecondCost"]

tipos = [
    case("a2-twister-estagios", "Twister nível 11, Hardwood Spear branca 20%; config whirlwindStages=3 (estágios do Whirlwind consumidos); HitSpeed/HitTime da skill; inimigo normal nível 45",
         "Huntress", 45, [[("Twister", 11)]], HIT + RATE + COST, items=[weapon(SPEAR)], config={"whirlwindStages": 3}),
    case("a2-twister-sem-estagios", "Twister nível 11, Hardwood Spear branca 20%, sem estágios na config; inimigo normal nível 45",
         "Huntress", 45, [[("Twister", 11)]], HIT + RATE + COST, items=[weapon(SPEAR)]),
    case("a2-flame-wall-fakehit", "Flame Wall nível 8 (fakeHit: o hit não conta, só o Ignite que ele aplica); inimigo normal nível 30",
         "Sorceress", 30, [[("Flame Wall", 8)]], HIT + IGNITE + COST),
    case("a2-totem-arc", "Arc nível 8 no Spell Totem nível 8 (o totem conjura; custo do jogador; limite de totens do statSet da gem do totem); inimigo normal nível 30",
         "Sorceress", 30, [[("Spell Totem", 8), ("Arc", 8)]], HIT + TOTEM + COST + PER_SECOND),
    case("a2-totem-arc-support", "Arc nível 8 no Spell Totem nível 8 com Controlled Destruction; inimigo normal nível 30",
         "Sorceress", 30, [[("Spell Totem", 8), ("Arc", 8), ("Controlled Destruction", 1)]], HIT + TOTEM + COST),
    case("a2-herald-of-thunder-buff", "Herald of Thunder nível 8 como skill principal, statSet 1 (Buff, base_deal_no_damage): dano zero; Wooden Club branco 20%; inimigo normal nível 30",
         "Warrior", 30, [[("Herald of Thunder", 8)]], HIT, items=[weapon("Wooden Club")]),
    # Seals (Unleash): sem caso pequeno. O nome "Unleash" é também o de uma skill de cajado; o laboratório acha o
    # support e o motor acha a skill ativa pelo mesmo nome. Fica coberto pelas builds reais infernalist-ed-l15/l45/l75.
    case("a2-essence-drain-custo-por-segundo", "Essence Drain nível 5 sem supports: custo de Mana por segundo = custo x usos por segundo; inimigo normal nível 15",
         "Witch", 15, [[("Essence Drain", 5)]], HIT + COST + PER_SECOND),
    case("a2-warcry-infernal-cry", "Infernal Cry nível 9 como skill principal (tempo de uso de warcry); Wooden Club branco 20%; inimigo normal nível 33",
         "Warrior", 33, [[("Infernal Cry", 9)]], ["Speed", "WarcryCastTime", "ManaCost", "CombinedDPS"], items=[weapon("Wooden Club")]),
    case("a2-canal-wither", "Wither nível 8 (canalizada, sem dano de hit): ChannelTime e custo; inimigo normal nível 30",
         "Witch", 30, [[("Wither", 8)]], ["Speed", "ManaCost", "CombinedDPS"] + PER_SECOND),
]

PRE = HIT + RATE + COST
BOW = "Crude Bow"
predamage = [
    case("a2-pre-incinerate", "Incinerate nível 10 (preDamageFunc: tempo de canal pelos estágios); inimigo normal nível 40",
         "Sorceress", 40, [[("Incinerate", 10)]], HIT + COST),
    case("a2-pre-snipe", "Snipe nível 10, Crude Bow branco 20% (preDamageFunc: canal = channelPercentOfAttackTime); inimigo normal nível 40",
         "Ranger", 40, [[("Snipe", 10)]], PRE, items=[weapon(BOW)]),
    case("a2-pre-gathering-storm", "Gathering Storm nível 10, Gothic Quarterstaff branco 20% (preDamageFunc: canal = channelPercentOfAttackTime); inimigo normal nível 40",
         "Monk", 40, [[("Gathering Storm", 10)]], PRE, items=[weapon(STAFF)]),
    case("a2-pre-perfect-strike", "Perfect Strike nível 10, Felled Greatclub branco 20% (preDamageFunc: canal = channelPercentOfAttackTime); inimigo normal nível 40",
         "Warrior", 40, [[("Perfect Strike", 10)]], PRE, items=[weapon(MACE)]),
    case("a2-pre-shield-charge", "Shield Charge nível 10, Wooden Club e Splintered Tower Shield brancos 20% (preDamageFunc: tempos x1); inimigo normal nível 40",
         "Warrior", 40, [[("Shield Charge", 10)]], PRE, items=[weapon("Wooden Club"), weapon(SHIELD, "Weapon 2")]),
]

if __name__ == "__main__":
    for name, cases in [("escudo", escudo), ("tipos", tipos), ("predamage", predamage)]:
        (CASES / f"42-ataque2-{name}.json").write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(name, len(cases))
