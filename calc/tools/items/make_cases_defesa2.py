"""Gera oracle/cases/21-defesa2-*.json: velocidade de movimento, defesa por slot (`SlotName`, conversões por peça),
condições que a skill principal liga ("recently", formas, companion) e o que mais a parte Defesa 2 portou.

Cada caso é pequeno (poucas peças, nenhuma árvore) e reproduz uma causa achada nas builds reais
(`calc/docs/builds-reais.md`). Os modificadores vão ao motor por `build.mods` e ao PoB por `config.customMods`
(a mesma linha, lida pelo ModParser dele). Uso: python calc/tools/items/make_cases_defesa2.py
"""
from __future__ import annotations

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]

DEF = ["Life", "Mana", "Armour", "Evasion", "EnergyShield", "Ward", "Gear:Armour", "Gear:Evasion", "Gear:EnergyShield",
       "EvadeChance", "PhysicalDamageReduction", "MovementSpeedMod", "EffectiveMovementSpeedMod", "ActionSpeedMod"]


def item(rarity: str, base: str, *lines: str, name: str | None = None, quality: int | None = 20) -> str:
    out = [f"Rarity: {rarity}"]
    if name:
        out.append(name)
    out += [base, "--------"]
    if quality is not None:
        out += [f"Quality: +{quality}% (augmented)", "--------"]
    out.append("Item Level: 80")
    if lines:
        out += ["--------"] + list(lines)
    return "\n".join(out) + "\n"


def mod(stat: str, kind: str, value: float, *when, per=None) -> dict:
    m = {"stat": stat, "kind": kind, "value": value, "source": "Custom"}
    if when:
        m["when"] = list(when)
    if per:
        m["per"] = per
    return m


def slot(*names: str) -> dict:
    conds = [{"flag": f"SlotName:{n}"} for n in names]
    return conds[0] if len(conds) == 1 else {"any": conds}


def flag(name: str) -> dict:
    return {"flag": name}


CASES: list[dict] = []
# segunda palavra do nome do caso -> arquivo
FILES = {"movimento": "movimento", "slot": "slot", "hit": "condicoes", "attacked": "condicoes", "companion": "condicoes",
         "sem": "condicoes", "limiar": "limiar", "critico": "inimigo", "demon": "ascendencia", "smith": "ascendencia"}


def case(name: str, nota: str, cls: str, level: int, items=(), mods=(), lines=(), gems=None, fields=DEF, config=None,
         ascendancy=None, passives=None, **extra) -> None:
    b: dict = {"class": cls, "level": level}
    if ascendancy:
        b["ascendancy"] = ascendancy
    if passives:
        b["passives"] = list(passives)
    if items:
        b["items"] = [{"slot": s, "text": t} for s, t in items]
    if mods:
        b["mods"] = list(mods)
    if gems:
        b["skills"] = [{"gems": [{"name": n, "level": l, "quality": q} for n, l, q in group]} for group in gems]
        b["main"] = {"group": 1, "part": 1}
    cfg = {"enemyLevel": level, "enemyIsBoss": "None", **(config or {})}
    if lines:
        cfg["customMods"] = "\n".join(lines)
    b["config"] = cfg
    CASES.append({"name": name, "nota": nota, "build": b, "fields": list(fields), **extra})


PLATE = ("Body Armour", item("Normal", "Barbarian Plate"))
RING_MAIL = ("Body Armour", item("Normal", "Ring Mail"))
VEST = ("Body Armour", item("Normal", "Patchwork Vest"))
ROBE = ("Body Armour", item("Normal", "Avian Robe"))
HELM = ("Helmet", item("Normal", "Corroded Greathelm"))
HOOD = ("Helmet", item("Normal", "Rotted Hood"))
MITTS = ("Gloves", item("Normal", "Plated Mitts"))
BRACERS = ("Gloves", item("Normal", "Hunting Bracers"))
GREAVES = ("Boots", item("Normal", "Plated Greaves"))
BOOTS_EV = ("Boots", item("Normal", "Bound Boots"))
TOWER = ("Weapon 2", item("Normal", "Aged Tower Shield"))
TARGE = ("Weapon 2", item("Normal", "Ironwood Targe"))
FOCUS = ("Weapon 2", item("Normal", "Wreath Focus"))
MACE = ("Weapon 1", item("Normal", "Slim Mace"))

# 1. Velocidade de movimento (EffectiveMovementSpeedMod: 31 builds reais sem o campo).
case("defesa2-movimento-nu", "sem itens: 1.0", "Warrior", 30)
case("defesa2-movimento-armadura-escudo", "penalidade do corpo (5%) e do escudo (3%): BASE em MovementSpeed", "Warrior", 45,
     items=[PLATE, TOWER, MACE])
case("defesa2-movimento-botas-inc", "penalidade do corpo + '20% increased Movement Speed' nas botas", "Warrior", 45,
     items=[PLATE, ("Boots", item("Magic", "Plated Greaves", "20% increased Movement Speed"))])
case("defesa2-movimento-acao", "ActionSpeed reduzido e MovementSpeed aumentado", "Ranger", 45, items=[VEST],
     mods=[mod("ActionSpeed", "inc", -10), mod("MovementSpeed", "inc", 15)],
     lines=["10% reduced Action Speed", "15% increased Movement Speed"])
case("defesa2-movimento-nao-abaixo-da-base", "MovementSpeedCannotBeBelowBase com a penalidade do corpo", "Warrior", 45, items=[PLATE],
     mods=[mod("MovementSpeedCannotBeBelowBase", "flag", 1)], lines=["Movement Speed cannot be modified to below Base Value"])

# 2. Defesa por slot (árvore × itens que não são arma).
case("defesa2-slot-corpo-armour", "'80% increased Armour from Equipped Body Armour' só multiplica a base do corpo", "Warrior", 45,
     items=[PLATE, HELM, MITTS, GREAVES, TOWER],
     mods=[mod("Armour", "inc", 80, slot("Body Armour")), mod("Armour", "inc", 25), mod("Armour", "base", 100)],
     lines=["80% increased Armour from Equipped Body Armour", "25% increased Armour", "+100 to Armour"])
case("defesa2-slot-escudo-armour", "'from Equipped Shield': SlotName Weapon 2 e UsingShield", "Warrior", 45,
     items=[PLATE, TOWER, MACE],
     mods=[mod("Armour", "inc", 50, slot("Weapon 2"), flag("UsingShield"))],
     lines=["50% increased Armour from Equipped Shield"])
case("defesa2-slot-escudo-sem-escudo", "'from Equipped Shield' com Focus na mão 2: não vale", "Sorceress", 45,
     items=[ROBE, FOCUS],
     mods=[mod("EnergyShield", "inc", 50, slot("Weapon 2"), flag("UsingShield")), mod("EnergyShield", "inc", 40, slot("Weapon 2"), flag("UsingFocus"))],
     lines=["50% increased Energy Shield from Equipped Shield", "40% increased Energy Shield from Equipped Focus"])
case("defesa2-slot-evasion-dobrada-e-metade", "Evasion de Helmet/Gloves/Boots dobrada e do corpo pela metade (MORE por slot)", "Ranger", 45,
     items=[VEST, HOOD, BRACERS, BOOTS_EV],
     mods=[mod("Evasion", "more", 100, slot("Helmet", "Boots", "Gloves")), mod("Evasion", "more", -50, slot("Body Armour")), mod("Evasion", "inc", 30)],
     lines=["Evasion Rating from Equipped Helmet, Gloves and Boots is doubled", "Evasion Rating from Equipped Body Armour is halved",
            "30% increased Evasion Rating"])
case("defesa2-slot-iron-reflexes", "Evasion das peças convertida em Armour peça a peça, com o inc do slot", "Ranger", 45,
     items=[RING_MAIL, HOOD, BRACERS, TARGE],
     mods=[mod("IronReflexes", "flag", 1), mod("EvasionConvertToArmour", "base", 100), mod("Armour", "inc", 80, slot("Body Armour")),
           mod("Evasion", "inc", 40), mod("Armour", "inc", 20)],
     lines=["Converts all Evasion Rating to Armour", "80% increased Armour from Equipped Body Armour", "40% increased Evasion Rating",
            "20% increased Armour"])
case("defesa2-slot-es-global-e-peca", "Energy Shield de peça + base global + inc global", "Sorceress", 45,
     items=[ROBE, ("Helmet", item("Normal", "Druidic Circlet")), ("Ring 1", item("Magic", "Lazuli Ring", "+30 to maximum Energy Shield"))],
     mods=[mod("EnergyShield", "inc", 35)], lines=["35% increased maximum Energy Shield"])

# 3. Condições que a skill principal e as skills ativas ligam (outros grupos de skill × árvore).
case("defesa2-hit-recently-spell", "skill principal com hit liga HitRecently, HitSpellRecently e CastSpellRecently", "Sorceress", 45,
     items=[ROBE], gems=[[("Spark", 10, 0)]],
     mods=[mod("EnergyShield", "inc", 30, flag("HitRecently")), mod("Evasion", "inc", 40, flag("CastSpellRecently")),
           mod("Armour", "base", 200, flag("AttackedRecently"))],
     lines=["30% increased maximum Energy Shield if you have Hit an Enemy Recently", "40% increased Evasion Rating if you've Cast a Spell Recently",
            "+200 to Armour if you've Attacked Recently"])
case("defesa2-attacked-recently", "ataque como skill principal liga AttackedRecently e HitRecently", "Warrior", 45,
     items=[PLATE, MACE], gems=[[("Boneshatter", 10, 0)]],
     mods=[mod("Armour", "inc", 30, flag("HitRecently")), mod("Armour", "base", 200, flag("AttackedRecently")),
           mod("Evasion", "inc", 40, flag("CastSpellRecently"))],
     lines=["30% increased Armour if you have Hit an Enemy Recently", "+200 to Armour if you've Attacked Recently",
            "40% increased Evasion Rating if you've Cast a Spell Recently"])
case("defesa2-companion-in-presence", "skill que cria companion liga HaveCompanion; companionInPresence vale por padrão", "Ranger", 45,
     items=[RING_MAIL], gems=[[("Spark", 10, 0)], [("Wolf Pack", 10, 0)]],
     mods=[mod("Armour", "inc", 50, flag("CompanionInPresence")), mod("Evasion", "inc", 50, flag("CompanionInPresence"))],
     lines=["50% increased Armour while your Companion is in your Presence", "50% increased Evasion Rating while your Companion is in your Presence"])
case("defesa2-sem-companion", "sem skill de companion a linha não vale", "Ranger", 45,
     items=[RING_MAIL], gems=[[("Spark", 10, 0)]],
     mods=[mod("Armour", "inc", 50, flag("CompanionInPresence"))],
     lines=["50% increased Armour while your Companion is in your Presence"])

# 4. Limiares "igual a N% de <saída>" (tag PercentStat do PoB): Infernalist e Smith nas builds reais.
THRESH = DEF + ["StunThreshold", "AilmentThreshold"]
case("defesa2-limiar-energy-shield", "N% do Energy Shield somado aos limiares de stun e de ailment, mod a mod (ceil)", "Sorceress", 45,
     items=[ROBE, ("Helmet", item("Normal", "Druidic Circlet")), ("Gloves", item("Normal", "Ominous Gloves"))],
     mods=[mod("PercentStat:StunThreshold:EnergyShield", "base", 12), mod("PercentStat:StunThreshold:EnergyShield", "base", 8),
           mod("PercentStat:AilmentThreshold:EnergyShield", "base", 12), mod("EnergyShield", "inc", 37)],
     lines=["Add 12% of maximum Energy Shield to your Stun Threshold", "Add 8% of maximum Energy Shield to your Stun Threshold",
            "Add 12% of maximum Energy Shield to your Ailment Threshold", "37% increased maximum Energy Shield"], fields=THRESH)
case("defesa2-limiar-armour-das-pecas", "30% do Armour de base de cada peça (ArmourOn<slot>) no limiar de stun; escudo fica de fora", "Warrior", 45,
     items=[PLATE, HELM, MITTS, GREAVES, TOWER],
     mods=[mod(f"PercentStat:StunThreshold:ArmourOn{s}", "base", 30) for s in ("Helmet", "Gloves", "Boots", "Body Armour")] + [mod("Armour", "inc", 50)],
     lines=["Gain additional Stun Threshold equal to 30% of Item Armour on Equipped Armour Items", "50% increased Armour"], fields=THRESH)

# 5. EnemyModifier do jogador entregue ao inimigo: crítico do inimigo reduzido (TotalEHP da Spirit Walker L90).
EHP = DEF + ["EnemyCritEffect", "TotalEHP", "PhysicalMaximumHitTaken", "FireMaximumHitTaken"]
case("defesa2-critico-do-inimigo", "'Hits against you have 65% reduced Critical Damage Bonus': CritMultiplier INC no inimigo, lido com a flag Hit",
     "Warrior", 45, items=[PLATE],
     mods=[{"stat": "CritMultiplier", "kind": "inc", "value": -65, "source": "Custom", "target": "enemy", "when": [{"mod_flag": "Hit"}]}],
     lines=["Hits against you have 65% reduced Critical Damage Bonus"], fields=EHP)

# 6. Ascendências das builds reais (os nós de ascendência de cada uma, sem o resto da árvore).
REGEN = DEF + ["LifeRegenRecovery", "LifeDegen", "StunThreshold"]
case("defesa2-demon-form", "Infernalist: Demon Form ligada por padrão (inDemonForm), 10 Demonflame (placeholder), LifeDegen por stack",
     "Witch", 45, items=[ROBE], fields=REGEN, ascendancy="Infernalist", passives=[25239, 32699, 63484, 63894, 64379])
case("defesa2-demon-form-6-stacks", "Infernalist: demonFormStacks = 6", "Witch", 45, items=[ROBE], fields=REGEN,
     ascendancy="Infernalist", passives=[25239, 32699, 63484, 63894, 64379], config={"demonFormStacks": 6})
case("defesa2-demon-form-desligada", "Infernalist: inDemonForm = false", "Witch", 45, items=[ROBE], fields=REGEN,
     ascendancy="Infernalist", passives=[25239, 32699, 63484, 63894, 64379], config={"inDemonForm": False})
SMITH = [5852, 9988, 9997, 13772, 14960, 57959, 60913, 61039, 64962]
case("defesa2-smith-corpo-normal", "Smith of Kitava: 'Body Armour grants ...' com corpo Normal e +200 Armour por notável ligado",
     "Warrior", 75, items=[PLATE, HELM], fields=REGEN + ["FireResist", "Str"], ascendancy="Smith of Kitava", passives=SMITH)
case("defesa2-smith-sem-corpo", "Smith of Kitava sem body armour: as linhas 'Body Armour grants' não valem",
     "Warrior", 75, items=[HELM], fields=REGEN + ["FireResist", "Str"], ascendancy="Smith of Kitava", passives=SMITH)


def main() -> None:
    groups: dict[str, list[dict]] = {}
    for c in CASES:
        key = FILES[c["name"].split("-")[1]]
        groups.setdefault(key, []).append(c)
    out = CALC / "oracle" / "cases"
    for old in out.glob("21-defesa2-*.json"):
        old.unlink()
    for key, cases in groups.items():
        (out / f"21-defesa2-{key}.json").write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"21-defesa2-{key}.json: {len(cases)} casos")


if __name__ == "__main__":
    main()
