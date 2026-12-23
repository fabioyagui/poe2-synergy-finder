"""Gera os casos de gabarito da parte Gatilhos (`oracle/cases/43-gatilhos-*.json`).

Uso: python calc/tools/trigger/make_cases.py
Cada caso: build mínima (classe, nível, arma branca com 20% de qualidade, grupos de gems), inimigo explícito na
config e as condições em `nota`. A skill medida é a primeira gem ativa do grupo principal: a spell encaixada na
meta gem, que vem depois dela no grupo. Os valores do PoB são medidos pelo `oracle/parity.py`.
"""
import json
from pathlib import Path

CASES = Path(__file__).resolve().parents[2] / "oracle" / "cases"
NORMAL = {"enemyIsBoss": "None"}


def weapon(base, slot="Weapon 1"):
    return {"slot": slot, "text": f"Rarity: Normal\n{base}\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}


def case(name, nota, cls, level, groups, fields, items=(), config=None, group=1, mods=None):
    cfg = dict(NORMAL, enemyLevel=level)
    cfg.update(config or {})
    build = {"class": cls, "level": level, "items": list(items),
             "skills": [{"gems": [{"name": n, "level": l, "quality": 0} for n, l in gems]} for gems in groups],
             "main": {"group": group, "part": 1}, "config": cfg}
    if mods:
        build["mods"] = mods
    # Taxas de gatilho são números pequenos: a folga absoluta padrão (0,06) aceitaria qualquer valor.
    return {"name": name, "nota": nota, "build": build, "fields": fields, "abs": 1e-9}


TRIG = ["SkillTriggerRate", "EnergyPerSecond", "MaxEnergy", "Speed", "Time", "TriggerTime"]
CAP = ["TriggerRateCap"]
DMG = ["CritChance", "AverageDamage", "TotalDPS", "CombinedDPS", "CombinedAvg", "ManaCost", "ManaPerSecondCost"]
ALL = TRIG + DMG
# Uso próprio (o PoB não acha gatilho): sem os campos de gatilho, que o PoB não escreve.
SELF = ["Speed", "Time"] + DMG
STAFF, CLUB, SHIELD = "Gothic Quarterstaff", "Wooden Club", "Splintered Tower Shield"
COC, AIL, INV = "Cast on Critical", "Cast on Elemental Ailment", "Elemental Invocation"

critico = [
    case("g-coc-arc-ice-nova", "Arc nível 14 na Cast on Critical nível 14; origem Ice Nova nível 14 (outro grupo); sem arma; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (COC, 14)]], ALL, group=2),
    case("g-coc-duas-spells", "Arc e Comet nível 14 na Cast on Critical nível 14 (Energy máxima = soma das duas); origem Ice Nova nível 14; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), ("Comet", 14), (COC, 14)]], ALL, group=2),
    case("g-coc-recarga", "Frost Bomb nível 14 (com recarga: TriggerRateCap) na Cast on Critical nível 14; origem Ice Nova nível 14; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Frost Bomb", 14), (COC, 14)]], ALL + CAP, group=2),
    case("g-coc-monster-power", "Arc nível 14 na Cast on Critical nível 14; origem Ice Nova; config monsterPower=5; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (COC, 14)]], ALL, group=2, config={"monsterPower": 5}),
    case("g-coc-chefe", "Arc nível 14 na Cast on Critical nível 14; origem Ice Nova; inimigo Boss nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (COC, 14)]], ALL, group=2, config={"enemyIsBoss": "Boss"}),
    case("g-coc-duas-origens", "Arc nível 14 na Cast on Critical nível 14; candidatas Ice Nova e Firebolt nível 14 (vale a que mais dispara); inimigo normal nível 60",
         "Sorceress", 60, [[("Firebolt", 14)], [("Ice Nova", 14)], [("Arc", 14), (COC, 14)]], ALL, group=3),
    case("g-coc-ataque-padrao", "Arc nível 14 na Cast on Critical nível 14, sem outra skill: a origem é o ataque padrão do Gothic Quarterstaff branco 20% (grupo Default Attack do PoB); inimigo normal nível 60",
         "Monk", 60, [[("Arc", 14), (COC, 14)]], ALL, items=[weapon(STAFF)]),
    case("g-coc-ataque-listado", "Arc nível 14 na Cast on Critical nível 14; candidatas Falling Thunder nível 14 e o ataque padrão; Gothic Quarterstaff branco 20%; inimigo normal nível 60",
         "Monk", 60, [[("Falling Thunder", 14)], [("Arc", 14), (COC, 14)]], ALL, items=[weapon(STAFF)], group=2),
    case("g-coc-duas-armas", "Arc nível 14 na Cast on Critical nível 14; origem o ataque padrão de dois Wooden Club brancos 20%; inimigo normal nível 60",
         "Warrior", 60, [[("Arc", 14), (COC, 14)]], ALL, items=[weapon(CLUB), weapon(CLUB, "Weapon 2")]),
    case("g-coc-sem-origem", "Arc nível 14 na Cast on Critical nível 14, sem arma e sem outra skill: o PoB não acha origem e calcula como uso próprio; inimigo normal nível 60",
         "Sorceress", 60, [[("Arc", 14), (COC, 14)]], SELF),
    case("g-coc-energia-por-mod", "Arc nível 14 na Cast on Critical nível 14; origem Ice Nova; customMods 'Meta Skills gain 25% increased Energy'; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (COC, 14)]], ALL, group=2, config={"customMods": "Meta Skills gain 25% increased Energy"},
         mods=[{"stat": "EnergyGenerated", "kind": "inc", "value": 25, "when": [{"skill_type": "Meta"}], "source": "Custom"}]),
    case("g-coc-energy-retention", "Arc nível 14 na Cast on Critical nível 14 com Energy Retention (chance de devolver metade da Energy); origem Ice Nova; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (COC, 14), ("Energy Retention", 1)]], ALL, group=2),
    case("g-coc-suporte-na-spell", "Arc nível 14 com Controlled Destruction na Cast on Critical nível 14; origem Ice Nova; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (COC, 14), ("Controlled Destruction", 1)]], ALL, group=2),
]

# Sem Ember Fusillade: duas gems têm esse nome (a da skill e a do unique Dusk Vigil) e o PoB escolhe uma ou outra
# conforme o que mediu antes no mesmo processo.
hit = [
    case("g-fire-spell-on-hit", "Living Bomb nível 14 na Fire Spell on Hit nível 14; origem o ataque padrão do Wooden Club branco 20% (melee); inimigo normal nível 60",
         "Warrior", 60, [[("Living Bomb", 14), ("Fire Spell on Hit", 14)]], ALL, items=[weapon(CLUB)]),
    case("g-fire-spell-on-hit-listado", "Living Bomb nível 14 na Fire Spell on Hit nível 14; candidatas Boneshatter nível 14 e o ataque padrão; Wooden Club branco 20%; inimigo normal nível 60",
         "Warrior", 60, [[("Boneshatter", 14)], [("Living Bomb", 14), ("Fire Spell on Hit", 14)]], ALL, items=[weapon(CLUB)], group=2),
    case("g-fire-spell-on-hit-so-spell", "Living Bomb nível 14 na Fire Spell on Hit nível 14; só Ice Nova como outra skill e sem arma (nenhum ataque melee): uso próprio; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Living Bomb", 14), ("Fire Spell on Hit", 14)]], SELF, group=2),
    case("g-thundergods-wrath", "Arc nível 14 na Thundergod's Wrath nível 14; candidatas Falling Thunder nível 14 e o ataque padrão; Gothic Quarterstaff branco 20%; inimigo normal nível 60",
         "Monk", 60, [[("Falling Thunder", 14)], [("Arc", 14), ("Thundergod's Wrath", 14)]], ALL, items=[weapon(STAFF)], group=2),
]

ailment = [
    case("g-ailment-freeze", "Arc nível 14 na Cast on Elemental Ailment nível 14; origem Ice Nova nível 14 (Freeze); inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (AIL, 14)]], ALL, group=2),
    case("g-ailment-shock", "Ice Nova nível 14 na Cast on Elemental Ailment nível 14; origem Arc nível 14 (Shock); inimigo normal nível 60",
         "Sorceress", 60, [[("Arc", 14)], [("Ice Nova", 14), (AIL, 14)]], ALL, group=2),
    case("g-ailment-ignite", "Arc nível 14 na Cast on Elemental Ailment nível 14; origem Firebolt nível 14 (Ignite); inimigo normal nível 60",
         "Sorceress", 60, [[("Firebolt", 14)], [("Arc", 14), (AIL, 14)]], ALL, group=2),
    case("g-ailment-chefe", "Arc nível 14 na Cast on Elemental Ailment nível 14; origem Ice Nova nível 14; inimigo Boss nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (AIL, 14)]], ALL, group=2, config={"enemyIsBoss": "Boss"}),
    case("g-invocation-freeze", "Arc nível 14 na Elemental Invocation nível 14 (guarda Energy; a taxa é limitada pela recarga da Invocation); origem Ice Nova nível 14; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (INV, 14)]], ALL + CAP, group=2),
    case("g-invocation-capacitor", "Arc nível 14 na Elemental Invocation nível 14 com Energy Capacitor (Energy máxima); origem Ice Nova nível 14; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (INV, 14), ("Energy Capacitor", 1)]], ALL + CAP, group=2),
    case("g-invocation-comet", "Comet nível 14 na Elemental Invocation nível 14; origem Arc nível 14 (Shock); inimigo normal nível 60",
         "Sorceress", 60, [[("Arc", 14)], [("Comet", 14), (INV, 14)]], ALL + CAP, group=2),
]

defesa = [
    case("g-block", "Arc nível 14 na Cast on Block nível 14; Wooden Club e Splintered Tower Shield brancos 20%; bloqueios pelos golpes do inimigo padrão; inimigo normal nível 60",
         "Warrior", 60, [[("Arc", 14), ("Cast on Block", 14)]], ALL + ["EffectiveBlockChance", "enemySkillTime"], items=[weapon(CLUB), weapon(SHIELD, "Weapon 2")]),
    case("g-block-melee", "Arc nível 14 na Cast on Block nível 14; Wooden Club e Splintered Tower Shield brancos 20%; config enemyDamageType=Melee; inimigo normal nível 60",
         "Warrior", 60, [[("Arc", 14), ("Cast on Block", 14)]], ALL, items=[weapon(CLUB), weapon(SHIELD, "Weapon 2")], config={"enemyDamageType": "Melee"}),
    case("g-block-sem-escudo", "Arc nível 14 na Cast on Block nível 14 sem escudo (sem bloqueio): uso próprio; inimigo normal nível 60",
         "Warrior", 60, [[("Arc", 14), ("Cast on Block", 14)]], SELF, items=[weapon(CLUB)]),
    case("g-curse-on-block", "Vulnerability nível 14 na Curse on Block nível 14; Wooden Club e Splintered Tower Shield brancos 20%; inimigo normal nível 60",
         "Warrior", 60, [[("Vulnerability", 14), ("Curse on Block", 14)]], TRIG + ["ManaCost"], items=[weapon(CLUB), weapon(SHIELD, "Weapon 2")]),
    case("g-dodge", "Arc nível 14 na Cast on Dodge nível 14 (rolando sem parar); inimigo normal nível 60",
         "Sorceress", 60, [[("Arc", 14), ("Cast on Dodge", 14)]], ALL),
    case("g-dodge-velocidade", "Arc nível 14 na Cast on Dodge nível 14; customMods '20% increased Movement Speed'; inimigo normal nível 60",
         "Sorceress", 60, [[("Arc", 14), ("Cast on Dodge", 14)]], ALL, config={"customMods": "20% increased Movement Speed"},
         mods=[{"stat": "MovementSpeed", "kind": "inc", "value": 20, "source": "Custom"}]),
]

outros = [
    case("g-charm", "Arc nível 14 na Cast on Charm Use nível 14; config multiplierCharmChargesUsedPerSecond=8; inimigo normal nível 60",
         "Sorceress", 60, [[("Arc", 14), ("Cast on Charm Use", 14)]], ALL, config={"multiplierCharmChargesUsedPerSecond": 8}),
    case("g-charm-sem-config", "Arc nível 14 na Cast on Charm Use nível 14, sem cargas de Charm na config: uso próprio; inimigo normal nível 60",
         "Sorceress", 60, [[("Arc", 14), ("Cast on Charm Use", 14)]], SELF),
    case("g-nao-suportada-minion-death", "Arc nível 14 na Cast on Minion Death nível 14: meta gem que o PoB não calcula (is not supported yet), DPS como uso próprio; inimigo normal nível 60",
         "Sorceress", 60, [[("Arc", 14), ("Cast on Minion Death", 14)]], SELF),
    case("g-nao-suportada-melee-kill", "Arc nível 14 na Cast on Melee Kill nível 14: meta gem que o PoB não calcula, DPS como uso próprio; Wooden Club branco 20%; inimigo normal nível 60",
         "Warrior", 60, [[("Arc", 14), ("Cast on Melee Kill", 14)]], SELF, items=[weapon(CLUB)]),
    case("g-origem-como-principal", "Ice Nova nível 14 como skill principal, com Arc na Cast on Critical noutro grupo: a origem não muda por ter um gatilho na build; inimigo normal nível 60",
         "Sorceress", 60, [[("Ice Nova", 14)], [("Arc", 14), (COC, 14)]], ["Speed", "CritChance", "AverageDamage", "TotalDPS", "CombinedDPS"]),
]

if __name__ == "__main__":
    for name, cases in [("critico", critico), ("hit", hit), ("ailment", ailment), ("defesa", defesa), ("outros", outros)]:
        (CASES / f"43-gatilhos-{name}.json").write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(name, len(cases))
