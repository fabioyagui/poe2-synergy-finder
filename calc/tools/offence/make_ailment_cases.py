"""Gera os casos de gabarito da parte Ailments (`oracle/cases/41-ailments-*.json`).

Uso: python calc/tools/offence/make_ailment_cases.py
Cada caso: build mínima (classe, nível, arma branca com 20% de qualidade, grupo de gems), inimigo explícito na config
e as condições em `nota`. Os valores do PoB são medidos pelo `oracle/parity.py`.
"""
import json
from pathlib import Path

CASES = Path(__file__).resolve().parents[2] / "oracle" / "cases"
NORMAL = {"enemyIsBoss": "None"}


def weapon(base, slot="Weapon 1"):
    return {"slot": slot, "text": f"Rarity: Normal\n{base}\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}


def case(name, nota, cls, level, gems, fields, enemy_level=None, items=(), config=None, part=1, mods=None, **extra):
    cfg = dict(NORMAL, enemyLevel=enemy_level or level)
    if config is not None:
        cfg = config
    build = {"class": cls, "level": level, "items": list(items),
             "skills": [{"gems": [{"name": n, "level": l, "quality": 0} for n, l in gems]}],
             "main": {"group": 1, "part": part}, "config": cfg}
    if mods:
        build["mods"] = mods
    return dict({"name": name, "nota": nota, "build": build, "fields": fields}, **extra)


def damaging(a, stack=False):
    f = [f"{a}Chance", f"{a}ChancePerHit", f"{a}Duration", f"{a}DPS", f"{a}Damage", f"{a}StackPotential", f"{a}RollAverage",
         f"{a}MagnitudeEffect", f"{a}EffMult", f"{a}UnmitigatedDamage", f"{a}StacksMax", f"With{a}DPS"]
    if stack:
        f.append(f"Total{a}DPS")
    return f

TOTALS = ["TotalDPS", "TotalDotDPS", "CombinedDPS", "CombinedAvg", "EnemyAilmentThreshold"]
SPELL_IGNITE = ["IgniteChanceOnHit", "IgniteChanceOnCrit", "IgniteFireMin", "IgniteFireMax"] + damaging("Ignite") + TOTALS

ignite = [
    case("ail-ignite-fireball-normal40", "Fireball nível 10 sem supports; inimigo normal nível 40, sem resistência", "Sorceress", 40,
         [("Fireball", 10)], SPELL_IGNITE),
    case("ail-ignite-fireball-pinnacle", "Fireball nível 15 sem supports; config vazia: Pinnacle nível 82, 50% de resistência a Fire",
         "Sorceress", 60, [("Fireball", 15)], SPELL_IGNITE, config={}),
    case("ail-ignite-fireball-ignite1-eternal", "Fireball nível 12 com Ignite I e Eternal Flame I; inimigo normal nível 50",
         "Sorceress", 50, [("Fireball", 12), ("Ignite I", 1), ("Eternal Flame I", 1)], SPELL_IGNITE),
    case("ail-ignite-emberfusillade-boss", "Ember Fusillade nível 12 sem supports; chefe (Boss) nível 50, 30% de resistência elemental",
         "Sorceress", 50, [("Ember Fusillade", 12)], SPELL_IGNITE, config={"enemyIsBoss": "Boss", "enemyLevel": 50}),
    case("ail-ignite-fireball-critmode", "Fireball nível 10; ailmentMode CRIT (só ailments de crítico); inimigo normal nível 40",
         "Sorceress", 40, [("Fireball", 10)], SPELL_IGNITE, config=dict(NORMAL, enemyLevel=40, ailmentMode="CRIT")),
    case("ail-ignite-fireball-resist-75", "Fireball nível 10; inimigo normal nível 40 com 75% de resistência a Fire na config",
         "Sorceress", 40, [("Fireball", 10)], SPELL_IGNITE, config=dict(NORMAL, enemyLevel=40, enemyFireResist=75)),
]


ATTACK = ["Speed", "HitChance", "CritChance", "AverageDamage", "HeavyStunBuildupAvg"] + TOTALS
CLUB, GREATCLUB, STAFF, BOW = "Wooden Club", "Felled Greatclub", "Gothic Quarterstaff", "Crude Bow"

bleed_poison = [
    case("ail-bleed-boneshatter-bleed1", "Boneshatter nível 8 com Bleed I, Felled Greatclub branco 20%; inimigo normal nível 30",
         "Warrior", 30, [("Boneshatter", 8), ("Bleed I", 1)], damaging("Bleed") + ATTACK, items=[weapon(GREATCLUB)]),
    case("ail-bleed-boneshatter-bleed2-deepcuts", "Boneshatter nível 10 com Bleed II e Deep Cuts I, Felled Greatclub branco 20%; inimigo normal nível 40",
         "Warrior", 40, [("Boneshatter", 10), ("Bleed II", 1), ("Deep Cuts I", 1)], damaging("Bleed") + ATTACK, items=[weapon(GREATCLUB)]),
    case("ail-bleed-armourbreaker-dual", "Armour Breaker nível 8 com Bleed I, dois Wooden Club brancos 20% (duas mãos batendo); inimigo normal nível 30",
         "Warrior", 30, [("Armour Breaker", 8), ("Bleed I", 1)], damaging("Bleed") + ATTACK,
         items=[weapon(CLUB), weapon(CLUB, "Weapon 2")]),
    case("ail-bleed-earthquake-pinnacle", "Earthquake nível 12 (statSet 1) com Bleed I, Felled Greatclub branco 20%; config vazia (Pinnacle nível 82)",
         "Warrior", 50, [("Earthquake", 12), ("Bleed I", 1)], damaging("Bleed") + ATTACK, items=[weapon(GREATCLUB)], config={}),
    case("ail-bleed-leapslam-media", "Leap Slam nível 8 (showAverage: dano por uso) com Bleed I, Felled Greatclub branco 20%; inimigo normal nível 30",
         "Warrior", 30, [("Leap Slam", 8), ("Bleed I", 1)], damaging("Bleed") + ATTACK, items=[weapon(GREATCLUB)]),
    case("ail-poison-vinearrow-deadly", "Vine Arrow nível 10 com Poison I e Deadly Poison I, Crude Bow branco 20%; inimigo normal nível 40",
         "Ranger", 40, [("Vine Arrow", 10), ("Poison I", 1), ("Deadly Poison I", 1)], damaging("Poison") + ["PoisonDPSUnmitigated"] + ATTACK, items=[weapon(BOW)]),
    case("ail-poison-lightningarrow-boss", "Lightning Arrow nível 8 com Poison I, Crude Bow branco 20%; chefe (Boss) nível 30: poise do chefe no acúmulo de Heavy Stun",
         "Ranger", 30, [("Lightning Arrow", 8), ("Poison I", 1)], damaging("Poison") + ["PoisonDPSUnmitigated"] + ATTACK, items=[weapon(BOW)],
         config={"enemyIsBoss": "Boss", "enemyLevel": 30}),
    case("ail-poison-lightningarrow-poison1-escalating", "Lightning Arrow nível 10 com Poison I e Escalating Poison (stacks), Crude Bow branco 20%; inimigo normal nível 40",
         "Ranger", 40, [("Lightning Arrow", 10), ("Poison I", 1), ("Escalating Poison", 1)],
         damaging("Poison", True) + ["PoisonDPSUnmitigated"] + ATTACK, items=[weapon(BOW)]),
    case("ail-poison-killingpalm-poison1", "Killing Palm nível 7 (Culling Strike) com Poison I, Gothic Quarterstaff branco 20%; inimigo normal nível 25",
         "Monk", 25, [("Killing Palm", 7), ("Poison I", 1)], damaging("Poison") + ATTACK + ["CullPercent", "CullMultiplier", "CullingDPS"], items=[weapon(STAFF)]),
    case("ail-bleed-config-stacks", "Boneshatter nível 8 com Bleed I; mod direto: 40% de chance de Bleed a mais e 30% de magnitude de ailment (customMods no PoB); inimigo normal nível 30",
         "Warrior", 30, [("Boneshatter", 8), ("Bleed I", 1)], damaging("Bleed") + ATTACK, items=[weapon(GREATCLUB)],
         config=dict(NORMAL, enemyLevel=30, customMods="40% chance to inflict Bleeding on Hit\n30% increased Magnitude of Ailments you inflict"),
         mods=[{"stat": "BleedChance", "kind": "base", "value": 40}, {"stat": "AilmentMagnitude", "kind": "inc", "value": 30}]),
]

SHOCK = ["ShockChanceOnHit", "ShockChanceOnCrit", "ShockChance", "ShockDuration", "ShockEffectMod", "ShockLightningMin", "ShockLightningMax"]
CHILL = ["ChillChanceOnHit", "ChillChance", "ChillDuration", "ChillEffectMod", "chillMinimumThreshold"]
BUILDUP = ["FreezeBuildupAvg", "ElectrocuteBuildupAvg", "HeavyStunBuildupAvg", "PinBuildupAvg", "FreezeDurationMod",
           "EnemyStunDuration", "EnemyStunThresholdMod"]

nodamage = [
    case("ail-shock-arc-normal40", "Arc nível 10 sem supports; inimigo normal nível 40", "Sorceress", 40, [("Arc", 10)], SHOCK + BUILDUP + TOTALS),
    case("ail-shock-arc-pinnacle", "Arc nível 15 sem supports; config vazia (Pinnacle nível 82, 50% de resistência): a chance de Shock usa o dano mitigado",
         "Sorceress", 60, [("Arc", 15)], SHOCK + BUILDUP + TOTALS, config={}),
    case("ail-shock-arc-lasting-amplification", "Arc nível 12 com Lasting Shock e Amplification; inimigo normal nível 50",
         "Sorceress", 50, [("Arc", 12), ("Lasting Shock", 1), ("Amplification", 1)], SHOCK + BUILDUP + TOTALS),
    case("ail-electrocute-arc", "Arc nível 12 com Electrocute; inimigo normal nível 50",
         "Sorceress", 50, [("Arc", 12), ("Electrocute", 1)], SHOCK + BUILDUP + TOTALS),
    case("ail-chill-frostbolt-normal40", "Frostbolt nível 10 sem supports; inimigo normal nível 40", "Sorceress", 40, [("Frostbolt", 10)],
         CHILL + BUILDUP + TOTALS),
    case("ail-chill-icenova-freeze", "Ice Nova nível 12 com Freeze e Deep Freeze; inimigo normal nível 50", "Sorceress", 50,
         [("Ice Nova", 12), ("Freeze", 1), ("Deep Freeze", 1)], CHILL + BUILDUP + TOTALS),
    case("ail-chill-frostbolt-pinnacle", "Frostbolt nível 15 sem supports; config vazia (Pinnacle nível 82)", "Sorceress", 60, [("Frostbolt", 15)],
         ["ChillChanceOnHit", "chillMinimumThreshold"] + BUILDUP + TOTALS, config={}),
    case("ail-stun-boneshatter-brink", "Boneshatter nível 10 com Brink I, Felled Greatclub branco 20%; inimigo normal nível 40",
         "Warrior", 40, [("Boneshatter", 10), ("Brink I", 1)], ATTACK + ["FreezeDurationMod"], items=[weapon(GREATCLUB)]),
    case("ail-chill-icestrike-monk", "Ice Strike nível 9, Gothic Quarterstaff branco 20% (ataque: campos combinados das mãos); inimigo normal nível 35",
         "Monk", 35, [("Ice Strike", 9)], ["ChillDuration", "ChillEffectMod", "FreezeBuildupAvg", "FreezeDurationMod"] + ATTACK, items=[weapon(STAFF)]),
    case("ail-shock-lightningarrow", "Lightning Arrow nível 9, Crude Bow branco 20% (ataque); inimigo normal nível 35",
         "Ranger", 35, [("Lightning Arrow", 9)], ["ShockChance", "ShockDuration", "ShockEffectMod", "FreezeDurationMod"] + ATTACK, items=[weapon(BOW)]),
]

DOT = ["TotalDot", "TotalDotInstance", "TotalDotDPS", "WithDotDPS", "CombinedDPS", "CombinedAvg", "TotalDPS", "Speed", "Duration", "DurationMod"]

dot = [
    case("ail-dot-contagion-normal40", "Contagion nível 10 sem supports (sem hit); inimigo normal nível 40", "Witch", 40, [("Contagion", 10)],
         DOT + ["ChaosDot", "ChaosDotEffMult"]),
    case("ail-dot-contagion-pinnacle", "Contagion nível 15 sem supports; config vazia (Pinnacle nível 82)", "Witch", 60, [("Contagion", 15)],
         DOT + ["ChaosDot", "ChaosDotEffMult"], config={}),
    case("ail-dot-contagion-chaosres", "Contagion nível 10; inimigo normal nível 40 com 40% de resistência a Chaos", "Witch", 40, [("Contagion", 10)],
         DOT + ["ChaosDot", "ChaosDotEffMult"], config=dict(NORMAL, enemyLevel=40, enemyChaosResist=40)),
    case("ail-cull-killingpalm-boss", "Killing Palm nível 10 (Culling Strike), Gothic Quarterstaff branco 20%; chefe (Boss) nível 40: limiar de inimigo Unique",
         "Monk", 40, [("Killing Palm", 10)], ATTACK + ["CullPercent", "CullMultiplier", "CullingDPS"], items=[weapon(STAFF)],
         config={"enemyIsBoss": "Boss", "enemyLevel": 40}),
    case("ail-dot-tornado", "Tornado nível 10 sem supports; inimigo normal nível 40", "Ranger", 40, [("Tornado", 10)],
         DOT + ["PhysicalDot", "PhysicalDotEffMult"]),
    case("ail-dot-essencedrain-hit", "Essence Drain nível 10 (statSet 1: hit de Chaos, sem dano ao longo do tempo); inimigo normal nível 40", "Witch", 40,
         [("Essence Drain", 10)], ["TotalDPS", "TotalDot", "TotalDotDPS", "CombinedDPS", "CombinedAvg", "WithPoisonDPS", "WithBleedDPS", "WithIgniteDPS"]),
    case("ail-dot-contagion-supports", "Contagion nível 12 com Acute Affliction e Chaos Attunement (o que servir); inimigo normal nível 50", "Witch", 50,
         [("Contagion", 12), ("Acute Affliction", 1), ("Considered Casting", 1)], DOT + ["ChaosDot"]),
]

CHARGES = ["PowerCharges", "PowerChargesMax", "FrenzyCharges", "FrenzyChargesMax", "EnduranceCharges", "EnduranceChargesMax",
           "RemovablePowerCharges", "RemovableFrenzyCharges", "RemovableEnduranceCharges", "TotalCharges", "RemovableTotalCharges",
           "PowerChargesDuration"]

cargas = [
    case("ail-cargas-fallingthunder-power", "Falling Thunder nível 8 (statSet 1), Gothic Quarterstaff branco 20%; usePowerCharges (3 no máximo); inimigo normal nível 30",
         "Monk", 30, [("Falling Thunder", 8)], CHARGES + ["TotalDPS", "AverageDamage", "CombinedDPS"], items=[weapon(STAFF)],
         config=dict(NORMAL, enemyLevel=30, usePowerCharges=True)),
    case("ail-cargas-todas-override", "Falling Thunder nível 8; Power no máximo, Frenzy fixado em 2 e Endurance em 1 pela config; inimigo normal nível 30",
         "Monk", 30, [("Falling Thunder", 8)], CHARGES + ["TotalDPS", "AverageDamage", "CombinedDPS"], items=[weapon(STAFF)],
         config=dict(NORMAL, enemyLevel=30, usePowerCharges=True, useFrenzyCharges=True, overrideFrenzyCharges=2,
                     useEnduranceCharges=True, overrideEnduranceCharges=1)),
    case("ail-cargas-desligadas", "Arc nível 10 sem cargas ligadas na config: máximos escritos, cargas atuais zero; inimigo normal nível 40",
         "Sorceress", 40, [("Arc", 10)], CHARGES + ["TotalDPS"]),
    case("ail-cargas-mod-por-carga", "Arc nível 10; usePowerCharges e mod direto de 10% de dano de spell por Power Charge (customMods no PoB); inimigo normal nível 40",
         "Sorceress", 40, [("Arc", 10)], CHARGES + ["TotalDPS", "AverageDamage", "CombinedDPS"],
         config=dict(NORMAL, enemyLevel=40, usePowerCharges=True, customMods="10% increased Spell Damage per Power Charge"),
         mods=[{"stat": "Damage", "kind": "inc", "value": 10, "when": [{"mod_flag": "Spell"}], "per": {"stat": "Multiplier:PowerCharge", "div": 1}}]),
]

if __name__ == "__main__":
    for name, cases in [("ignite", ignite), ("bleed-poison", bleed_poison), ("sem-dano", nodamage), ("dot", dot), ("cargas", cargas)]:
        (CASES / f"41-ailments-{name}.json").write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(name, len(cases))
