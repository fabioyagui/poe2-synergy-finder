"""Specs das builds de fim de jogo montadas no laboratório (`make_endgame_builds.py`).

Cada spec: classe, ascendência, nível (85+), árvore (o que procurar no texto dos nós; sockets; nós de ascendência),
itens (raros de `labgear.rare`, uniques de `labgear.unique`), joias, grupos de gems e config. O conjunto cobre o que
as 31 builds antigas não cobrem: classes e ascendências da 1.0 (Shadow, Duelist, Abyssal Lich, Disciple of Varashta,
Ritualist, Martial Artist), duas armas, escudo, totens, armadilhas, minions como skill principal, gatilhos (meta gems),
uniques, joias (raras, Time-Lost e unique), runas, segundo conjunto de armas e a escolha dos nós de atributo.
São builds de teste do motor: os afixos são legais (tier e base), mas ninguém otimizou nem jogou nenhuma delas.
"""
from __future__ import annotations

from labgear import plain, rare, unique

# ---- pedidos de afixo (regex sobre o texto já com o valor máximo) ----
LIFE, MANA = r"^\+\d+ to maximum Life$", r"^\+\d+ to maximum Mana$"
STR, DEX, INT = r"^\+\d+ to Strength$", r"^\+\d+ to Dexterity$", r"^\+\d+ to Intelligence$"
FIRE, COLD, LIGHT, CHAOS = r"to Fire Resistance$", r"to Cold Resistance$", r"to Lightning Resistance$", r"to Chaos Resistance$"
ALLRES = r"to all Elemental Resistances$"
ARM, EVA, ES = r"^\d+% increased Armour$", r"^\d+% increased Evasion Rating$", r"^\d+% increased Energy Shield$"
ARM_F, EVA_F, ES_F = r"^\+\d+ to Armour$", r"^\+\d+ to Evasion Rating$", r"^\+\d+ to maximum Energy Shield$"
ARMEVA, ARMES, EVAES = r"increased Armour and Evasion$", r"increased Armour and Energy Shield$", r"increased Evasion and Energy Shield$"
MS = r"increased Movement Speed$"
PHYS, PHYS_F = r"^\d+% increased Physical Damage$", r"^Adds \d+ to \d+ Physical Damage$"
FIRE_F, COLD_F, LIGHT_F = r"^Adds \d+ to \d+ Fire Damage$", r"^Adds \d+ to \d+ Cold Damage$", r"^Adds \d+ to \d+ Lightning Damage$"
AS, CRIT_W = r"^\d+% increased Attack Speed$", r"to Critical Hit Chance$"
ATK_PHYS, ATK_FIRE, ATK_COLD, ATK_LIGHT = (r"Physical Damage to Attacks$", r"Fire Damage to Attacks$", r"Cold Damage to Attacks$",
                                           r"Lightning Damage to Attacks$")
ACC = r"^\+\d+ to Accuracy Rating$"
SPELL, CAST = r"^\d+% increased Spell Damage$", r"increased Cast Speed$"
SPELL_LVL, MELEE_LVL, PROJ_LVL, MINION_LVL = (r"Level of all Spell Skills$", r"Level of all Melee Skills$", r"Level of all Projectile Skills$",
                                              r"Level of all Minion Skills$")
CRIT, CRIT_DMG = r"^\d+% increased Critical Hit Chance$", r"increased Critical Damage Bonus$"
SPIRIT = r"^\+\d+ to Spirit$"
RARITY = r"increased Rarity of Items found$"
STUN_T = r"to Stun Threshold$"
FIRE_P, COLD_P, LIGHT_P, CHAOS_P = (r"^\d+% increased Fire Damage$", r"^\d+% increased Cold Damage$", r"^\d+% increased Lightning Damage$",
                                    r"^\d+% increased Chaos Damage$")

LIFE_FLASK, MANA_FLASK = plain("Ultimate Life Flask"), plain("Ultimate Mana Flask")


def armour_set(kind: str, helmet: str, body: str, gloves: str, boots: str, attr: str, rune: str = "Greater Iron Rune",
               skip: tuple = ()) -> dict:
    """Quatro peças raras do mesmo tipo de defesa, com vida, defesa da peça, resistências e o atributo da build."""
    pct, flat = {"arm": (ARM, ARM_F), "eva": (EVA, EVA_F), "es": (ES, ES_F), "armeva": (ARMEVA, None),
                 "armes": (ARMES, None), "evaes": (EVAES, None)}[kind]
    life = [] if kind == "es" else [LIFE]
    first = [pct] + ([flat] if flat else []) + life
    out = {"Helmet": rare("Lab Crown", helmet, first + [FIRE, COLD, attr], runes=[rune]),
           "Body Armour": rare("Lab Shell", body, first + [LIGHT, CHAOS, attr], runes=[rune, rune]),
           "Gloves": rare("Lab Grip", gloves, [pct] + life + [COLD, LIGHT, attr], runes=[rune]),
           "Boots": rare("Lab Stride", boots, [pct, MS] + life + [FIRE, CHAOS, LIGHT], runes=[rune])}
    return {k: v for k, v in out.items() if k not in skip}


def jewellery(attr: str, ring_extra: str, amulet_extra: list[str], ring1: str = "Ruby Ring", ring2: str = "Sapphire Ring",
              amulet: str = "Stellar Amulet", belt: str = "Fine Belt", skip: tuple = ()) -> dict:
    out = {"Ring 1": rare("Lab Loop", ring1, [LIFE, ring_extra, COLD, LIGHT, attr]),
           "Ring 2": rare("Lab Coil", ring2, [LIFE, ring_extra, FIRE, CHAOS, attr]),
           "Amulet": rare("Lab Charm", amulet, [LIFE] + amulet_extra + [ALLRES, attr]),
           "Belt": rare("Lab Girdle", belt, [LIFE, ARM_F, FIRE, COLD, STR]),
           "Flask 1": LIFE_FLASK, "Flask 2": MANA_FLASK}
    return {k: v for k, v in out.items() if k not in skip}


def g(*gems, lvl: int = 20, q: int = 20) -> list[tuple]:
    """Grupo de gems: a primeira é a ativa; todas no mesmo nível e qualidade, salvo tupla (nome, nível, qualidade)."""
    return [x if isinstance(x, tuple) else (x, lvl if i == 0 else 1, q if i == 0 else 0) for i, x in enumerate(gems)]


BUILDS: list[dict] = []
ERROS: list[str] = []


def build(fn):
    """Registra o spec; um erro de item (afixo impossível, base desconhecida) tira só essa build e fica em ERROS."""
    try:
        BUILDS.append(fn())
    except SystemExit as exc:
        ERROS.append(f"{fn.__name__}: {exc}")
    return fn


@build
def titan():
    return dict(
        nome="titan-earthquake-l92", classe="Warrior", ascendencia="Titan", nivel=92,
        tipo="ataque de slam com maça de duas mãos (Earthquake), warcry, 2 uniques, joia Time-Lost",
        arvore={"alvos": [r"Slam", r"Two Handed|Two-Handed", r"Mace", r"maximum Life", r"increased Armour", r"Stun Buildup",
                          r"Melee Damage", r"Area of Effect"], "sockets": 3},
        atributos={"Str": 1},
        itens={"Weapon 1": rare("Lab Maul", "Ruination Maul", [PHYS, PHYS_F, MELEE_LVL, AS, STR],
                                runes=["Greater Iron Rune", "Greater Iron Rune"]),
               **armour_set("arm", "Imperial Greathelm", "Warlord Cuirass", "Massive Mitts", "Tasalian Greaves", STR, skip=("Body Armour",)),
               "Body Armour": unique("Kaom's Heart", runes=["Greater Body Rune", "Greater Body Rune"]),
               **jewellery(STR, ATK_PHYS, [SPIRIT, MELEE_LVL], skip=("Belt",)),
               "Belt": unique("Meginord's Girdle")},
        joias=[rare("Lab Ruby", "Ruby", [r"increased Melee Damage", r"increased Armour$", r"increased Stun Buildup$", r"increased Critical Damage Bonus"]),
               rare("Lab Ruby II", "Ruby", [r"increased Damage with Maces", r"^\d+% increased Area of Effect$", r"increased Skill Effect Duration"]),
               rare("Lab Lost Ruby", "Time-Lost Ruby", [r"increased Melee Damage", r"increased Armour$"], radius="Small")],
        grupos=[g("Earthquake", "Fist of War III", "Brutality II", "Magnified Area II", "Heavy Swing", "Aftershock II"),
                g("Leap Slam", "Momentum"), g("Seismic Cry", "Enraged Warcry II"), g("Herald of Ash"), g("Scavenged Plating")],
        config={"enemyIsBoss": "Pinnacle", "useEnduranceCharges": True})


@build
def warbringer():
    return dict(
        nome="warbringer-totem-shield-l90", ativa=2, classe="Warrior", ascendencia="Warbringer", nivel=90,
        tipo="totem de ataque (Shockwave Totem) com maça de uma mão e escudo, warcries, unique",
        arvore={"alvos": [r"Totem", r"Shield", r"Block", r"Warcr", r"increased Armour", r"maximum Life", r"Mace"], "sockets": 2},
        atributos={"Str": 3, "Dex": 1},
        itens={"Weapon 1": rare("Lab Hammer", "Fortified Hammer", [PHYS, PHYS_F, FIRE_F, AS, MELEE_LVL, STR], runes=["Greater Iron Rune"]),
               "Weapon 2": rare("Lab Wall", "Tawhoan Tower Shield", [ARM, ARM_F, LIFE, FIRE, COLD, STR], runes=["Greater Robust Rune"]),
               **armour_set("arm", "Imperial Greathelm", "Warlord Cuirass", "Massive Mitts", "Tasalian Greaves", STR, skip=("Body Armour",)),
               "Body Armour": unique("The Brass Dome", runes=["Greater Body Rune", "Greater Body Rune"]),
               **jewellery(STR, ATK_FIRE, [SPIRIT, MELEE_LVL])},
        joias=[rare("Lab Ruby", "Ruby", [r"increased Totem Damage", r"increased Totem Life", r"increased Totem Placement speed", r"increased Stun Threshold$"]),
               rare("Lab Ruby II", "Ruby", [r"increased Block chance", r"increased Armour$", r"increased Warcry Speed", r"increased Life Regeneration rate"])],
        grupos=[g("Shockwave Totem", "Hardy Totems II", "Magnified Area II", "Brutality II", "Heavy Swing"),
                g("Boneshatter", "Fist of War III", "Rapid Attacks II", "Close Combat II"),
                g("Shield Charge"), g("Ancestral Cry"), g("Fortifying Cry"), g("Herald of Ash")],
        config={"enemyIsBoss": "Boss"})


@build
def deadeye():
    return dict(
        nome="deadeye-lightning-arrow-l92", classe="Ranger", ascendencia="Deadeye", nivel=92,
        tipo="ataque de arco (Lightning Arrow) com aljava, frenzy charges, mark, 2 uniques",
        arvore={"alvos": [r"Bow", r"Projectile", r"Lightning Damage", r"Evasion", r"Critical", r"Attack Speed", r"Mark", r"Frenzy"], "sockets": 3},
        atributos={"Dex": 3, "Int": 1},
        itens={"Weapon 1": rare("Lab Bow", "Fanatic Bow", [PHYS, LIGHT_F, COLD_F, AS, PROJ_LVL, CRIT], runes=["Greater Storm Rune", "Greater Storm Rune"]),
               "Weapon 2": rare("Lab Quiver", "Visceral Quiver", [ATK_LIGHT, ATK_PHYS, ACC, AS, PROJ_LVL, DEX]),
               **armour_set("eva", "Freebooter Cap", "Corsair Coat", "Polished Bracers", "Drakeskin Boots", DEX, skip=("Helmet",)),
               "Helmet": unique("Starkonja's Head", runes=["Greater Iron Rune"]),
               **jewellery(DEX, ATK_LIGHT, [SPIRIT, PROJ_LVL], ring1="Topaz Ring", ring2="Emerald Ring", skip=("Amulet",)),
               "Amulet": unique("Choir of the Storm")},
        joias=[rare("Lab Emerald", "Emerald", [r"increased Damage with Bows", r"increased Lightning Damage", r"increased Attack Speed", r"increased Critical Damage Bonus"]),
               rare("Lab Emerald II", "Emerald", [r"increased Projectile Damage$", r"increased Evasion Rating", r"increased chance to Shock", r"increased Movement Speed"]),
               rare("Lab Lost Emerald", "Time-Lost Emerald", [r"increased Projectile Damage$", r"Notable Passive Skills in Radius"], radius="Small")],
        grupos=[g("Lightning Arrow", "Lightning Mastery", "Elemental Penetration", "Heavy Projectiles II", "Longshot II", "Multishot II"),
                g("Lightning Rod", "Overabundance II", "Pierce III"), g("Herald of Thunder"), g("Sniper's Mark"),
                g("Wind Dancer"), g("Combat Frenzy")],
        config={"enemyIsBoss": "Boss", "useFrenzyCharges": True})


@build
def pathfinder():
    return dict(
        nome="pathfinder-poison-l90", classe="Ranger", ascendencia="Pathfinder", nivel=90,
        tipo="ataque de arco com poison (Poisonburst Arrow), curse, herald, 2 uniques",
        arvore={"alvos": [r"Poison", r"Chaos Damage", r"Bow", r"Ailment", r"Evasion", r"Flask", r"Projectile Damage"], "sockets": 2},
        atributos={"Dex": 2, "Int": 1},
        itens={"Weapon 1": rare("Lab Bow", "Fanatic Bow", [PHYS, PHYS_F, ACC, AS, PROJ_LVL, DEX], runes=["Greater Iron Rune", "Greater Iron Rune"]),
               "Weapon 2": unique("Murkshaft"),
               **armour_set("eva", "Freebooter Cap", "Corsair Coat", "Polished Bracers", "Drakeskin Boots", DEX),
               **jewellery(DEX, ATK_PHYS, [SPIRIT, PROJ_LVL], ring1="Amethyst Ring", ring2="Emerald Ring", skip=("Ring 1",)),
               "Ring 1": unique("Venopuncture")},
        joias=[rare("Lab Emerald", "Emerald", [r"increased Magnitude of Poison you inflict", r"increased Damage with Bows", r"increased Poison Duration", r"Damaging Ailments deal damage"]),
               rare("Lab Emerald II", "Emerald", [r"increased Magnitude of Ailments you inflict", r"increased Projectile Damage$", r"increased chance to inflict Ailments", r"increased Duration of Damaging Ailments"])],
        grupos=[g("Poisonburst Arrow", "Poison III", "Deadly Poison II", "Swift Affliction II", "Escalating Poison", "Corrosion"),
                g("Gas Arrow", "Bursting Plague", "Chaos Mastery"), g("Plague Bearer"), g("Herald of Plague"),
                g("Despair", "Heightened Curse"), g("Wind Dancer")],
        config={"enemyIsBoss": "Boss"})


@build
def witchhunter():
    return dict(
        nome="witchhunter-crossbow-l91", classe="Mercenary", ascendencia="Witchhunter", nivel=91,
        tipo="besta com munição (Explosive Shot) e granadas, 2 uniques",
        arvore={"alvos": [r"Crossbow", r"Grenade", r"Projectile", r"Fire Damage", r"Armour and Evasion|increased Armour|Evasion Rating",
                          r"Reload", r"Critical"], "sockets": 2},
        atributos={"Str": 1, "Dex": 2},
        itens={"Weapon 1": rare("Lab Crossbow", "Siege Crossbow", [PHYS, PHYS_F, FIRE_F, AS, PROJ_LVL, CRIT], runes=["Greater Desert Rune", "Greater Desert Rune"]),
               **armour_set("armeva", "Gladiatorial Helm", "Thane Mail", "Blacksteel Gauntlets", "Blacksteel Sabatons", DEX, skip=("Body Armour",)),
               "Body Armour": unique("Belly of the Beast", runes=["Greater Body Rune", "Greater Body Rune"]),
               **jewellery(DEX, ATK_FIRE, [SPIRIT, PROJ_LVL], skip=("Belt",)),
               "Belt": unique("Headhunter")},
        joias=[rare("Lab Emerald", "Emerald", [r"increased Damage with Crossbows", r"increased Projectile Damage$", r"increased Crossbow Reload speed", r"increased Attack Speed"]),
               rare("Lab Ruby", "Ruby", [r"increased Fire Damage", r"^\d+% increased Area of Effect$", r"increased Flammability Magnitude", r"increased Critical Damage Bonus"])],
        grupos=[g("Explosive Shot", "Fire Penetration II", "Heavy Projectiles II", "Double Barrel III", "Ignite III", "Fire Mastery"),
                g("Explosive Grenade", "Short Fuse II", "Payload", "Magnified Area II"), g("Gas Grenade", "Corrosion"),
                g("Herald of Ash"), g("Emergency Reload")],
        config={"enemyIsBoss": "Pinnacle"})


@build
def tactician():
    return dict(
        nome="tactician-ballista-l90", ativa=2, classe="Mercenary", ascendencia="Tactician", nivel=90,
        tipo="totens de besta (Siege Ballista, Artillery Ballista), banner, 2 uniques",
        arvore={"alvos": [r"Totem", r"Crossbow", r"Projectile", r"Banner", r"Armour and Evasion|increased Armour|Evasion Rating", r"Pin"],
                "sockets": 2},
        atributos={"Str": 1, "Dex": 1},
        itens={"Weapon 1": rare("Lab Crossbow", "Siege Crossbow", [PHYS, PHYS_F, LIGHT_F, AS, PROJ_LVL, STR], runes=["Greater Iron Rune", "Greater Iron Rune"]),
               **armour_set("armeva", "Gladiatorial Helm", "Thane Mail", "Blacksteel Gauntlets", "Blacksteel Sabatons", STR, skip=("Helmet",)),
               "Helmet": unique("Ironride", runes=["Greater Iron Rune"]),
               **jewellery(STR, ATK_PHYS, [SPIRIT, PROJ_LVL], ring1="Topaz Ring", skip=("Ring 1",)),
               "Ring 1": unique("Call of the Brotherhood")},
        joias=[rare("Lab Ruby", "Ruby", [r"increased Totem Damage", r"increased Totem Life", r"increased Totem Placement speed", r"increased Skill Effect Duration"]),
               rare("Lab Emerald", "Emerald", [r"increased Damage with Crossbows", r"increased Projectile Damage$", r"increased Pin Buildup", r"increased Attack Speed"])],
        grupos=[g("Siege Ballista", "Hardy Totems II", "Heavy Projectiles II", "Magnified Area II", "Brutality II"),
                g("Artillery Ballista", "Pin III", "Maim"), g("Mortar Cannon"), g("War Banner"), g("Herald of Thunder")],
        config={"enemyIsBoss": "Boss", "bannerPlanted": True})


@build
def invoker():
    return dict(
        nome="invoker-ice-strike-l93", classe="Monk", ascendencia="Invoker", nivel=93,
        tipo="ataque de bastão (Ice Strike), gatilho (Cast on Critical + Comet), power e frenzy charges, 2 uniques, joia Time-Lost",
        arvore={"alvos": [r"Quarterstaff|Quarterstaves", r"Cold Damage", r"Critical", r"Evasion and Energy Shield|Evasion Rating|maximum Energy Shield",
                          r"Attack Speed", r"Power Charge", r"Elemental Damage"], "sockets": 3},
        atributos={"Dex": 2, "Int": 1},
        itens={"Weapon 1": rare("Lab Staff", "Aegis Quarterstaff", [PHYS, COLD_F, LIGHT_F, AS, MELEE_LVL, CRIT], runes=["Greater Glacial Rune", "Greater Glacial Rune"]),
               **armour_set("evaes", "Grinning Mask", "Austere Garb", "Secured Wraps", "Daggerfoot Shoes", DEX, skip=("Gloves",)),
               "Gloves": unique("Hand of Wisdom and Action", runes=["Greater Iron Rune"]),
               **jewellery(DEX, ATK_COLD, [SPIRIT, MELEE_LVL], ring1="Sapphire Ring", ring2="Topaz Ring", skip=("Amulet",)),
               "Amulet": unique("Astramentis")},
        joias=[rare("Lab Emerald", "Emerald", [r"increased Damage with Quarterstaves", r"increased Elemental Damage", r"increased Attack Speed", r"increased Critical Damage Bonus"]),
               rare("Lab Sapphire", "Sapphire", [r"increased Cold Damage", r"increased maximum Energy Shield", r"increased Freeze Buildup$", r"Meta Skills gain"]),
               rare("Lab Lost Sapphire", "Time-Lost Sapphire", [r"increased Cold Damage", r"increased Cast Speed"], radius="Small")],
        grupos=[g("Ice Strike", "Cold Mastery", "Ice Bite II", "Rapid Attacks II", "Elemental Armament II", "Crescendo II"),
                g("Cast on Critical", "Comet", "Boundless Energy II"), g("Tempest Bell", "Concentrated Area"),
                g("Charged Staff"), g("Herald of Ice", "Glacier"), g("Combat Frenzy")],
        config={"enemyIsBoss": "Pinnacle", "usePowerCharges": True, "useFrenzyCharges": True})


@build
def stormweaver():
    return dict(
        nome="stormweaver-arc-l92", classe="Sorceress", ascendencia="Stormweaver", nivel=92,
        tipo="spell (Arc) com varinha e foco, Energy Shield, Archmage, gatilho por ailment, 2 uniques",
        arvore={"alvos": [r"Lightning Damage", r"Spell Damage", r"Shock", r"maximum Energy Shield", r"Cast Speed", r"maximum Mana",
                          r"Critical"], "sockets": 3},
        atributos={"Int": 1},
        itens={"Weapon 1": rare("Lab Wand", "Dueling Wand", [MANA, SPELL_LVL, CAST, INT], runes=["Greater Mind Rune"]),
               "Weapon 2": rare("Lab Focus", "Tasalian Focus", [ES, ES_F, SPELL_LVL, CAST, LIGHT, INT], runes=["Greater Mind Rune"]),
               **armour_set("es", "Ancestral Tiara", "Feathered Raiment", "Sirenscale Gloves", "Sekhema Sandals", INT, rune="Greater Mind Rune"),
               **jewellery(INT, MANA, [SPIRIT, SPELL_LVL], ring1="Sapphire Ring", ring2="Topaz Ring", skip=("Ring 2", "Belt")),
               "Ring 2": unique("Dream Fragments"), "Belt": unique("Midnight Braid")},
        joias=[rare("Lab Sapphire", "Sapphire", [r"increased Spell Damage", r"increased maximum Energy Shield", r"increased Cast Speed", r"increased Critical Damage Bonus"]),
               rare("Lab Emerald", "Emerald", [r"increased Lightning Damage", r"increased Magnitude of Shock you inflict", r"increased chance to Shock", r"increased Shock Duration"]),
               rare("Lab Sapphire II", "Sapphire", [r"increased Elemental Damage", r"faster start of Energy Shield Recharge", r"increased Mana Regeneration Rate", r"Meta Skills gain"])],
        grupos=[g("Arc", "Lightning Mastery", "Shock Conduction II", "Rapid Casting II", "Elemental Focus", "Arcane Surge"),
                g("Orb of Storms", "Overabundance II"), g("Cast on Elemental Ailment", "Comet", "Boundless Energy II"),
                g("Archmage"), g("Mana Tempest"), g("Lightning Conduit", "Considered Casting")],
        config={"enemyIsBoss": "Pinnacle", "usePowerCharges": True})


@build
def assassin():
    return dict(
        nome="assassin-dual-daggers-l92", classe="Shadow", ascendencia="Assassin", nivel=92,
        tipo="classe da 1.0: duas adagas (Viper Strike), poison e crítico, mark concedido pela ascendência, 2 uniques",
        arvore={"alvos": [r"Dagger", r"Critical", r"Poison", r"Dual Wield", r"Evasion", r"Attack Speed", r"Ambush|Stealth", r"Melee Damage"],
                "sockets": 3},
        atributos={"Dex": 2, "Int": 1},
        itens={"Weapon 1": rare("Lab Fang", "Crescent Dagger", [PHYS, PHYS_F, COLD_F, AS, MELEE_LVL, CRIT], runes=["Greater Iron Rune"]),
               "Weapon 2": rare("Lab Sting", "Crescent Dagger", [PHYS, PHYS_F, LIGHT_F, AS, CRIT, DEX], runes=["Greater Iron Rune"]),
               **armour_set("evaes", "Grinning Mask", "Austere Garb", "Secured Wraps", "Daggerfoot Shoes", DEX, skip=("Gloves",)),
               "Gloves": unique("Snakebite", runes=["Greater Iron Rune"]),
               **jewellery(DEX, ATK_PHYS, [SPIRIT, MELEE_LVL], ring1="Amethyst Ring", ring2="Emerald Ring", skip=("Amulet",)),
               "Amulet": unique("Rondel of Fragility")},
        joias=[rare("Lab Sapphire", "Sapphire", [r"increased Damage with Daggers", r"increased Chaos Damage", r"increased Critical Damage Bonus", r"Damaging Ailments deal damage"]),
               rare("Lab Emerald", "Emerald", [r"increased Magnitude of Poison you inflict", r"increased Damage with Ambushing Skills", r"increased Attack Speed", r"increased Poison Duration"]),
               rare("Lab Emerald II", "Emerald", [r"increased Attack Damage", r"increased Evasion Rating", r"increased Critical Damage Bonus", r"increased Movement Speed"])],
        grupos=[g("Viper Strike", "Poison III", "Deadly Poison II", "Rapid Attacks II", "Swift Affliction II", "Close Combat II"),
                g("Whirling Blades", "Impale"), g("Shadow Assault", "Culling Strike II"), g("Blade of Night"),
                g("Herald of Plague"), g("Cloak of Darkness")],
        config={"enemyIsBoss": "Pinnacle", "usePowerCharges": True})


@build
def infiltrator():
    return dict(
        nome="infiltrator-traps-l90", classe="Shadow", ascendencia="Infiltrator", nivel=90,
        tipo="classe da 1.0: armadilhas (Shrapnel Trap, Fire Trap) com adaga, unique",
        arvore={"alvos": [r"Trap", r"Hazard", r"Dagger", r"Critical", r"Evasion", r"Area of Effect", r"Fire Damage"], "sockets": 2},
        atributos={"Dex": 1, "Int": 1},
        itens={"Weapon 1": rare("Lab Fang", "Crescent Dagger", [PHYS, PHYS_F, FIRE_F, AS, CRIT, DEX], runes=["Greater Iron Rune"]),
               "Weapon 2": rare("Lab Gadget", "Mechanised Trap", [PHYS, PHYS_F, FIRE_F, AS, CRIT, DEX]),
               **armour_set("evaes", "Grinning Mask", "Austere Garb", "Secured Wraps", "Daggerfoot Shoes", INT, skip=("Boots",)),
               "Boots": unique("Powertread", runes=["Greater Iron Rune"]),
               **jewellery(DEX, ATK_FIRE, [SPIRIT, PROJ_LVL], ring1="Ruby Ring", ring2="Amethyst Ring")},
        joias=[rare("Lab Sapphire", "Sapphire", [r"increased Trap Damage", r"^\d+% increased Area of Effect$", r"Cooldown Recovery Rate for throwing Traps", r"Hazards have"]),
               rare("Lab Emerald", "Emerald", [r"increased Hazard Damage", r"increased Evasion Rating", r"increased Critical Damage Bonus", r"increased Pin Buildup"])],
        grupos=[g("Shrapnel Trap", "Multitrap", "Calculated Traps", "Controlled Hazard", "Brutality II"),
                g("Fire Trap", "Ignite III", "Fire Mastery"), g("Cluster Trap"), g("Ethereal Knives", "Impale"), g("Herald of Ash")],
        config={"enemyIsBoss": "Boss"})


@build
def infernalist():
    return dict(
        nome="infernalist-skeletons-l92", classe="Witch", ascendencia="Infernalist", nivel=92,
        tipo="minions como skill principal (Skeletal Arsonist), cetro e escudo, offering, 2 uniques",
        arvore={"alvos": [r"Minion", r"Spirit", r"Offering", r"maximum Energy Shield", r"maximum Life", r"Presence"], "sockets": 3},
        atributos={"Int": 3, "Str": 1},
        itens={"Weapon 1": rare("Lab Sceptre", "Hallowed Sceptre", [MANA, MINION_LVL, ALLRES, INT, STR], runes=["Greater Mind Rune"]),
               "Weapon 2": rare("Lab Crest", "Blacksteel Crest Shield", [ARMES, LIFE, FIRE, COLD, STR], runes=["Greater Robust Rune"]),
               **armour_set("es", "Ancestral Tiara", "Feathered Raiment", "Sirenscale Gloves", "Sekhema Sandals", INT, rune="Greater Mind Rune",
                            skip=("Body Armour", "Boots")),
               "Body Armour": unique("Vis Mortis", runes=["Greater Mind Rune", "Greater Mind Rune"]),
               "Boots": unique("Bones of Ullr", runes=["Greater Mind Rune"]),
               **jewellery(INT, MANA, [SPIRIT, MINION_LVL], ring1="Sapphire Ring", ring2="Ruby Ring")},
        joias=[rare("Lab Sapphire", "Sapphire", [r"Minions deal \d+% increased Damage", r"increased maximum Energy Shield", r"Minions have \d+% increased Attack and Cast Speed", r"Minions have \+\d+% to all Elemental Resistances"]),
               rare("Lab Ruby", "Ruby", [r"Minions have \d+% increased maximum Life", r"Minions have \d+% increased Area of Effect", r"Minions have \d+% additional Physical Damage Reduction", r"increased Life Regeneration rate"]),
               rare("Lab Sapphire II", "Sapphire", [r"Minions deal \d+% increased Damage", r"Offerings have", r"Minions have \d+% increased Critical Damage Bonus", r"Offering Skills have"])],
        grupos=[g("Skeletal Arsonist", "Minion Mastery", "Feeding Frenzy II", "Fire Mastery", "Elemental Army", "Magnified Area II"),
                g("Skeletal Warrior", "Meat Shield II", "Minion Pact II"), g("Skeletal Cleric"), g("Pain Offering", "Prolonged Duration II"),
                g("Raging Spirits"), g("Flame Wall", "Fire Exposure")],
        config={"enemyIsBoss": "Boss"})


@build
def abyssal_lich():
    return dict(
        nome="abyssal-lich-bonestorm-l90", classe="Witch", ascendencia="Abyssal Lich", nivel=90,
        tipo="ascendência da 1.0: spell físico canalizado (Bonestorm) com cajado unique, curses (Blasphemy), Energy Shield",
        arvore={"alvos": [r"Physical Damage", r"Spell Damage", r"Curse", r"maximum Energy Shield", r"Cast Speed", r"Critical", r"Chaos Damage"],
                "sockets": 2},
        atributos={"Int": 1},
        itens={"Weapon 1": unique("The Unborn Lich", runes=["Greater Mind Rune", "Greater Mind Rune"]),
               **armour_set("es", "Ancestral Tiara", "Feathered Raiment", "Sirenscale Gloves", "Sekhema Sandals", INT, rune="Greater Mind Rune"),
               **jewellery(INT, SPELL, [SPIRIT, SPELL_LVL], ring1="Amethyst Ring", ring2="Sapphire Ring", skip=("Ring 1",)),
               "Ring 1": unique("Doedre's Damning")},
        joias=[rare("Lab Sapphire", "Sapphire", [r"increased Spell Damage", r"increased Curse Magnitudes", r"increased Cast Speed", r"increased Curse Duration"]),
               rare("Lab Sapphire II", "Sapphire", [r"increased Chaos Damage", r"increased maximum Energy Shield", r"increased Critical Damage Bonus", r"faster Curse Activation"])],
        grupos=[g("Bonestorm", "Physical Mastery", "Brutality II", "Rapid Casting II", "Concentrated Area", "Impale"),
                g("Bone Cage", "Magnified Area II"), g("Blasphemy", "Vulnerability", "Heightened Curse"),
                g("Despair", "Focused Curse"), g("Abyssal Pact"), g("Sigil of Power")],
        config={"enemyIsBoss": "Pinnacle", "usePowerCharges": True})


@build
def amazon():
    return dict(
        nome="amazon-spear-buckler-l91", classe="Huntress", ascendencia="Amazon", nivel=91,
        tipo="lança e broquel com o SEGUNDO conjunto de armas ativo (lança unique + broquel), Lightning Spear, frenzy charges",
        arvore={"alvos": [r"Spear", r"Projectile", r"Lightning Damage", r"Evasion", r"Parr", r"Accuracy", r"Critical", r"Frenzy"], "sockets": 2},
        atributos={"Dex": 3, "Str": 1},
        itens={"Weapon 1": rare("Lab Spear", "Grand Spear", [PHYS, PHYS_F, LIGHT_F, AS, PROJ_LVL, CRIT], runes=["Greater Storm Rune"]),
               "Weapon 2": rare("Lab Buckler", "Desert Buckler", [EVA, EVA_F, LIFE, FIRE, COLD, DEX], runes=["Greater Robust Rune"]),
               "Weapon 1 Swap": unique("Daevata's Wind", runes=["Greater Storm Rune"]),
               "Weapon 2 Swap": rare("Lab Buckler II", "Desert Buckler", [EVA, EVA_F, LIFE, LIGHT, CHAOS, DEX], runes=["Greater Robust Rune"]),
               **armour_set("eva", "Freebooter Cap", "Corsair Coat", "Polished Bracers", "Drakeskin Boots", DEX),
               **jewellery(DEX, ATK_LIGHT, [SPIRIT, PROJ_LVL], ring1="Topaz Ring", ring2="Emerald Ring")},
        joias=[rare("Lab Emerald", "Emerald", [r"increased Damage with Spears", r"increased Lightning Damage", r"increased Attack Speed", r"increased Critical Damage Bonus"]),
               rare("Lab Emerald II", "Emerald", [r"increased Parry Damage", r"increased Evasion Rating", r"increased Stun Threshold while Parrying", r"increased Parried Debuff Duration"])],
        grupos=[g("Lightning Spear", "Lightning Mastery", "Elemental Penetration", "Heavy Projectiles II", "Multishot II", "Rapid Attacks II"),
                g("Rake", "Bleed IV", "Rapid Attacks II"), g("Whirlwind Lance"), g("Herald of Thunder"), g("Sniper's Mark"), g("Combat Frenzy")],
        conjunto2=True,
        config={"enemyIsBoss": "Boss", "useFrenzyCharges": True})


@build
def amazon_main_group_on_set_1():
    """A mesma build com os grupos de skill ligados só ao conjunto 1 e o conjunto 2 ativo no ItemSet: o PoB calcula no
    conjunto 1 (caso do importador para `GetSocketGroupWeaponSet`)."""
    spec = dict(next(b for b in BUILDS if b["nome"] == "amazon-spear-buckler-l91"))
    spec.update(nome="amazon-spear-buckler-l91-grupo-no-conjunto1", grupos_no_conjunto1=True,
                tipo="a build da Amazon com o conjunto 2 ativo no ItemSet e o grupo principal ligado só ao conjunto 1: o PoB calcula no conjunto 1")
    return spec


@build
def master_at_arms():
    return dict(
        nome="maa-sword-mace-l90", classe="Duelist", ascendencia="Master at Arms", nivel=90,
        tipo="classe da 1.0: espada + maça de uma mão (tipos diferentes), Cyclone; segundo conjunto guardado com espada de duas mãos",
        arvore={"alvos": [r"Sword", r"Dual Wield", r"Attack Speed", r"Melee Damage", r"Armour and Evasion|increased Armour|Evasion Rating",
                          r"Lightning Damage", r"maximum Life", r"Critical"], "sockets": 2, "asc": ["Manifold Master"]},
        atributos={"Str": 1, "Dex": 1},
        itens={"Weapon 1": rare("Lab Blade", "Molten Shortsword", [PHYS, PHYS_F, LIGHT_F, AS, MELEE_LVL, CRIT], runes=["Greater Storm Rune"]),
               "Weapon 2": rare("Lab Hammer", "Fortified Hammer", [PHYS, PHYS_F, LIGHT_F, AS, MELEE_LVL, STR], runes=["Greater Storm Rune"]),
               "Weapon 1 Swap": rare("Lab Longsword", "Balanced Longsword", [PHYS, PHYS_F, FIRE_F, AS, MELEE_LVL, STR], runes=["Greater Iron Rune", "Greater Iron Rune"]),
               **armour_set("armeva", "Gladiatorial Helm", "Thane Mail", "Blacksteel Gauntlets", "Blacksteel Sabatons", STR, skip=("Helmet",)),
               "Helmet": unique("The Smiling Knight", runes=["Greater Iron Rune"]),
               **jewellery(STR, ATK_LIGHT, [SPIRIT, MELEE_LVL], ring1="Topaz Ring")},
        joias=[rare("Lab Ruby", "Ruby", [r"increased Damage with Swords", r"increased Melee Damage", r"increased Critical Damage Bonus", r"Gain \d+ Rage on Melee Hit"]),
               rare("Lab Emerald", "Emerald", [r"increased Lightning Damage", r"increased Attack Damage", r"increased Attack Speed", r"increased chance to Shock"])],
        grupos=[g("Cyclone", "Lightning Mastery", "Rapid Attacks II", "Elemental Armament II", "Rage III", "Close Combat II"),
                g("Charged Slash", "Shock Conduction II"), g("Perforate"), g("Herald of Thunder"), g("Conduit")],
        config={"enemyIsBoss": "Pinnacle"})


@build
def shaman():
    return dict(
        nome="shaman-bear-maul-l90", classe="Druid", ascendencia="Shaman", nivel=90,
        tipo="ataque em forma de urso com talismã (Maul, Furious Slam), Rage, warcry, unique",
        arvore={"alvos": [r"Shapeshift", r"Rage", r"Slam", r"Talisman", r"Armour", r"maximum Life", r"Melee Damage", r"Warcr"], "sockets": 2},
        atributos={"Str": 2, "Int": 1},
        itens={"Weapon 1": rare("Lab Talisman", "Maji Talisman", [PHYS, PHYS_F, FIRE_F, AS, MELEE_LVL, STR], runes=["Greater Iron Rune", "Greater Iron Rune"]),
               **armour_set("armes", "Cryptic Crown", "Seastorm Mantle", "Adherent Cuffs", "Cryptic Leggings", STR, skip=("Gloves",)),
               "Gloves": unique("Atziri's Acuity", runes=["Greater Iron Rune"]),
               **jewellery(STR, ATK_PHYS, [SPIRIT, MELEE_LVL])},
        joias=[rare("Lab Ruby", "Ruby", [r"increased Damage while Shapeshifted", r"to Maximum Rage", r"Gain \d+ Rage on Melee Hit", r"increased Stun Buildup$"]),
               rare("Lab Ruby II", "Ruby", [r"increased Melee Damage", r"increased Armour$", r"increased Warcry Speed", r"increased Critical Damage Bonus"])],
        grupos=[g("Maul", "Rage III", "Rapid Attacks II", "Brutality II", "Close Combat II", "Heavy Swing"),
                g("Furious Slam", "Fist of War III", "Magnified Area II"), g("Rampage"), g("Ferocious Roar"), g("Herald of Ash")],
        config={"enemyIsBoss": "Boss"})


@build
def blood_mage():
    return dict(
        nome="bloodmage-exsanguinate-l90", classe="Witch", ascendencia="Blood Mage", nivel=90,
        tipo="spell físico pago com Life (Exsanguinate, Reap), crítico, curse, cajado raro, unique",
        arvore={"alvos": [r"Physical Damage", r"Spell Damage", r"Critical", r"maximum Life", r"maximum Energy Shield", r"Cast Speed", r"Bleed"],
                "sockets": 2},
        atributos={"Int": 2, "Str": 1},
        itens={"Weapon 1": rare("Lab Staff", "Ravenous Staff", [MANA, SPELL_LVL, CAST, INT], runes=["Greater Mind Rune", "Greater Mind Rune"]),
               **armour_set("es", "Ancestral Tiara", "Feathered Raiment", "Sirenscale Gloves", "Sekhema Sandals", INT, rune="Greater Body Rune",
                            skip=("Helmet",)),
               "Helmet": unique("Atziri's Disdain", runes=["Greater Body Rune"]),
               **jewellery(INT, SPELL, [SPIRIT, SPELL_LVL], ring1="Ruby Ring", ring2="Amethyst Ring")},
        joias=[rare("Lab Sapphire", "Sapphire", [r"increased Spell Damage", r"increased maximum Energy Shield", r"increased Cast Speed", r"increased Critical Damage Bonus"]),
               rare("Lab Ruby", "Ruby", [r"increased Global Physical Damage", r"increased Magnitude of Bleeding you inflict", r"of Skill Mana Costs Converted to Life Costs", r"increased Bleeding Duration"])],
        grupos=[g("Exsanguinate", "Physical Mastery", "Brutality II", "Rapid Casting II", "Chain II", "Bleed IV"),
                g("Reap", "Magnified Area II"), g("Vulnerability", "Heightened Curse"), g("Blood Boil"), g("Sigil of Power")],
        config={"enemyIsBoss": "Boss"})


@build
def ritualist():
    return dict(
        nome="ritualist-blood-hunt-l90", classe="Huntress", ascendencia="Ritualist", nivel=90,
        tipo="lança e broquel unique (Blood Hunt, Rake), bleed, terceiro anel da ascendência, 2 uniques",
        arvore={"alvos": [r"Spear", r"Bleed", r"Physical Damage", r"Evasion", r"Attack Speed", r"Critical", r"maximum Life"], "sockets": 2,
                "asc": ["Unfurled Finger"]},
        atributos={"Dex": 2, "Str": 1},
        itens={"Weapon 1": rare("Lab Spear", "Grand Spear", [PHYS, PHYS_F, ACC, AS, MELEE_LVL, CRIT], runes=["Greater Iron Rune"]),
               "Weapon 2": unique("Rondel de Ezo", runes=["Greater Robust Rune"]),
               **armour_set("eva", "Freebooter Cap", "Corsair Coat", "Polished Bracers", "Drakeskin Boots", DEX),
               **jewellery(DEX, ATK_PHYS, [SPIRIT, MELEE_LVL], ring1="Ruby Ring", ring2="Emerald Ring"),
               "Ring 3": unique("Blackheart")},
        joias=[rare("Lab Emerald", "Emerald", [r"increased Damage with Spears", r"increased Attack Damage", r"increased Attack Speed", r"increased Critical Damage Bonus"]),
               rare("Lab Ruby", "Ruby", [r"increased Magnitude of Bleeding you inflict", r"increased Global Physical Damage", r"increased Bleeding Duration", r"increased amount of Life Leeched"])],
        grupos=[g("Blood Hunt", "Brutality II", "Rapid Attacks II", "Close Combat II", "Bleed IV", "Heavy Swing"),
                g("Rake", "Deep Cuts II"), g("Rapid Assault"), g("Herald of Blood"), g("Wind Dancer")],
        config={"enemyIsBoss": "Boss"})


@build
def varashta():
    return dict(
        nome="varashta-fireball-l90", classe="Sorceress", ascendencia="Disciple of Varashta", nivel=90,
        tipo="ascendência da 1.0: spell de fogo (Fireball) com cajado, skills concedidas pela ascendência, Energy Shield, unique",
        arvore={"alvos": [r"Fire Damage", r"Spell Damage", r"Ignite|Flammability", r"maximum Energy Shield", r"Cast Speed", r"Critical", r"Area of Effect"],
                "sockets": 2},
        atributos={"Int": 1},
        itens={"Weapon 1": rare("Lab Staff", "Ravenous Staff", [MANA, SPELL_LVL, CAST, INT], runes=["Greater Desert Rune", "Greater Desert Rune"]),
               **armour_set("es", "Ancestral Tiara", "Feathered Raiment", "Sirenscale Gloves", "Sekhema Sandals", INT, rune="Greater Mind Rune",
                            skip=("Body Armour",)),
               "Body Armour": unique("Cloak of Flame", runes=["Greater Mind Rune", "Greater Mind Rune"]),
               **jewellery(INT, SPELL, [SPIRIT, SPELL_LVL], ring1="Ruby Ring", ring2="Sapphire Ring")},
        joias=[rare("Lab Ruby", "Ruby", [r"increased Fire Damage", r"^\d+% increased Area of Effect$", r"increased Flammability Magnitude", r"increased Critical Damage Bonus"]),
               rare("Lab Sapphire", "Sapphire", [r"increased Spell Damage", r"increased Ignite Magnitude", r"increased Cast Speed", r"Add \d+% of maximum Energy Shield to your Stun Threshold"])],
        grupos=[g("Fireball", "Fire Mastery", "Fire Penetration II", "Rapid Casting II", "Ignite III", "Scouring Flame"),
                g("Flame Wall", "Fire Exposure"), g("Solar Orb", "Magnified Area II"), g("Elemental Weakness", "Heightened Curse"),
                g("Archmage"), g("Flameblast", "Considered Casting")],
        config={"enemyIsBoss": "Pinnacle"})
