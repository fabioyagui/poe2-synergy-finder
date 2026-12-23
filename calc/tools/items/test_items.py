"""Itens de teste da parte Itens: usados por `make_fixtures.py` (testes de unidade em Rust contra o PoB) e por
`make_cases.py` (casos do teste de gabarito). Texto no formato do jogo (Ctrl+C) ou do PoB (dentro de `<Item>`).

Os valores das propriedades no cabeçalho (Physical Damage, Armour...) são só o que o texto mostra: nem o PoB nem o
motor os usam. Os itens do Squire vêm de `oracle/builds/squire-companion.json` (jogo) e `oracle/builds/squire.xml`.
"""
from __future__ import annotations

import html
import json
import re
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]


def game(rarity: str, name: str, base: str | None, *sections: str) -> str:
    head = f"Rarity: {rarity}\n{name}\n" + (f"{base}\n" if base else "")
    return head + "".join("--------\n" + s.strip() + "\n" for s in sections)


WHITES = {
    # (slot, texto): um item branco de cada tipo de peça, qualidade 20 (ver nota em make_cases.py)
    "branco-maca-1m": ("Weapon 1", game("Normal", "Morning Star", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-espada-2m": ("Weapon 1", game("Normal", "Montante", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-arco": ("Weapon 1", game("Normal", "Crude Bow", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-besta": ("Weapon 1", game("Normal", "Cumbrous Crossbow", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-bordao": ("Weapon 1", game("Normal", "Smooth Quarterstaff", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-lanca": ("Weapon 1", game("Normal", "Bladed Spear", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-cetro": ("Weapon 1", game("Normal", "Shrine Sceptre", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-varinha": ("Weapon 1", game("Normal", "Offering Wand", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-escudo-torre": ("Weapon 2", game("Normal", "Ancestor Tower Shield", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-broquel": ("Weapon 2", game("Normal", "Pearl Buckler", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-foco": ("Weapon 2", game("Normal", "Whorl Focus", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-elmo-armadura": ("Helmet", game("Normal", "Fierce Greathelm", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-elmo-es": ("Helmet", game("Normal", "Desert Circlet", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-peito-arm-eva": ("Body Armour", game("Normal", "Trailblazer Armour", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-peito-evasao": ("Body Armour", game("Normal", "Strider Vest", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-peito-es": ("Body Armour", game("Normal", "Imperial Robe", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-luvas-arm-es": ("Gloves", game("Normal", "Ornate Cuffs", None, "Quality: +20% (augmented)", "Item Level: 60")),
    "branco-botas-eva-es": ("Boots", game("Normal", "Treerunner Shoes", None, "Quality: +20% (augmented)", "Item Level: 60")),
    # sem linha de qualidade e com 12%: confere o que o PoB faz com a qualidade ao colar o item
    "branco-elmo-sem-qualidade": ("Helmet", game("Normal", "Fierce Greathelm", None, "Item Level: 60")),
    "branco-peito-q12": ("Body Armour", game("Normal", "Colosseum Plate", None, "Quality: +12% (augmented)", "Item Level: 60")),
    "branco-amuleto": ("Amulet", game("Normal", "Lapis Amulet", None, "Item Level: 60", "+13 to Intelligence (implicit)")),
    "branco-anel": ("Ring 1", game("Normal", "Topaz Ring", None, "Item Level: 60", "+25% to Lightning Resistance (implicit)")),
    "branco-cinto": ("Belt", game("Normal", "Sinew Belt", None, "Item Level: 60", "+18 to Strength (implicit)\nHas 1 Charm Slot (implicit)")),
}

RARES = {
    "raro-maca-local": ("Weapon 1", game(
        "Rare", "Doom Bane", "Morning Star",
        "Quality: +20% (augmented)\nPhysical Damage: 100-150 (augmented)\nCritical Hit Chance: 6.50%\nAttacks per Second: 1.60 (augmented)",
        "Requires: Level 45, 80 Str", "Item Level: 70",
        "85% increased Physical Damage\nAdds 12 to 21 Physical Damage\nAdds 5 to 9 Fire Damage\nAdds 1 to 30 Lightning Damage\n+1.2% to Critical Hit Chance\n14% increased Attack Speed\n+25 to Strength\n+120 to Accuracy Rating")),
    "raro-espada-frio-crit": ("Weapon 1", game(
        "Rare", "Storm Edge", "Montante",
        "Quality: +20% (augmented)", "Item Level: 70",
        "Adds 10 to 17 Cold Damage\n25% increased Elemental Damage with Attacks\n+18% to Critical Damage Bonus\n8% reduced Attack Speed\nLeeches 6.5% of Physical Damage as Life\nGrants 3 Life per Enemy Hit")),
    "raro-arco": ("Weapon 1", game(
        "Rare", "Gale Wing", "Crude Bow",
        "Quality: +20% (augmented)", "Item Level: 70",
        "Adds 8 to 15 Physical Damage\n40% increased Physical Damage\n+2 to Level of all Projectile Skills\n10% increased Attack Speed\n+19 to Dexterity\n+2 to Weapon Range")),
    "raro-besta": ("Weapon 1", game(
        "Rare", "Bolt Thrower", "Cumbrous Crossbow",
        "Quality: +20% (augmented)", "Item Level: 70",
        "60% increased Physical Damage\n12% increased Attack Speed\n15% increased Reload Speed\n+14 to Dexterity")),
    "raro-escudo": ("Weapon 2", game(
        "Rare", "Wall Guard", "Ancestor Tower Shield",
        "Quality: +20% (augmented)", "Item Level: 70",
        "Grants Skill: Raise Shield",
        "70% increased Armour\n+55 to Armour\n18% increased Block chance\n+80 to maximum Life\n+31% to Fire Resistance\n+12% to Chaos Resistance")),
    "raro-elmo-arm-es": ("Helmet", game(
        "Rare", "Dread Crown", "Hallowed Crown",
        "Quality: +20% (augmented)", "Item Level: 70",
        "55% increased Armour and Energy Shield\n+30 to Armour\n+18 to maximum Energy Shield\n+90 to maximum Life\n+70 to maximum Mana\n+22 to Intelligence\n+28% to Cold Resistance")),
    "raro-peito-eva-es": ("Body Armour", game(
        "Rare", "Night Shroud", "Clandestine Jacket",
        "Quality: +20% (augmented)", "Item Level: 70",
        "80% increased Evasion and Energy Shield\n+45 to Evasion Rating\n+30 to maximum Energy Shield\n+110 to maximum Life\n+35 to Spirit\n+33% to Lightning Resistance\n+170 to Stun Threshold")),
    "raro-luvas-evasao": ("Gloves", game(
        "Rare", "Viper Grip", "Refined Bracers",
        "Quality: +20% (augmented)", "Item Level: 70",
        "60% increased Evasion Rating\n+40 to Evasion Rating\nAdds 4 to 9 Physical Damage to Attacks\n+60 to Accuracy Rating\n10% increased Attack Speed\n+15 to Dexterity")),
    "raro-botas": ("Boots", game(
        "Rare", "Dusk Stride", "Bastion Sabatons",
        "Quality: +20% (augmented)", "Item Level: 70",
        "30% increased Movement Speed\n45% increased Armour and Evasion\n+60 to maximum Life\n+25% to Fire Resistance\n+25% to Cold Resistance\n+25% to Lightning Resistance")),
    "raro-amuleto": ("Amulet", game(
        "Rare", "Soul Locket", "Lapis Amulet", "Item Level: 70",
        "+14 to Intelligence (implicit)",
        "+50 to Spirit\n12% increased maximum Life\n+30 to all Attributes\n25% increased maximum Energy Shield\n+15% to all Elemental Resistances\n8% increased Rarity of Items found\n+2 to Level of all Minion Skills")),
    "raro-anel-pob": ("Ring 1", "Rarity: RARE\nGloom Finger\nRuby Ring\nUnique ID: bbfc486a20fef0c4fadf3cea5aeae653474b62aec483aa4de949df5505a9a11d\nItem Level: 82\nLevelReq: 59\nImplicits: 1\n+27% to Fire Resistance\nAdds 11 to 16 Fire damage to Attacks\n+103 to maximum Life\n+58 to maximum Mana\n+31 to Strength\n+34% to Fire Resistance\n+16% to Cold Resistance\n"),
    "raro-anel2-pob": ("Ring 2", "Rarity: RARE\nBeast Spiral\nSapphire Ring\nUnique ID: ca01949cdc159171af735ad32c14b25b9371eeed3672c70b9ea04874042b75d4\nItem Level: 82\nLevelReq: 60\nImplicits: 1\n+25% to Cold Resistance\n21% increased Cold Damage\n+136 to maximum Life\n+170 to maximum Mana\n+30 to Strength\n+29% to Fire Resistance\n+40% to Cold Resistance\n"),
    "raro-cinto": ("Belt", game(
        "Rare", "Grim Cord", "Sinew Belt", "Item Level: 70",
        "+17 to Strength (implicit)\nHas 1 Charm Slot (implicit)",
        "+95 to maximum Life\n+140 to Armour\n20% increased Flask Life Recovery rate\n+30% to Fire Resistance\n+210 to Stun Threshold\n12% reduced Slowing Potency of Debuffs on You")),
    "magico-elmo": ("Helmet", game(
        "Magic", "Sturdy Fierce Greathelm of the Fox", None,
        "Quality: +20% (augmented)", "Item Level: 60",
        "40% increased Armour\n+12 to Dexterity")),
}

RUNES = {
    "runa-peito-pob": ("Body Armour", "Rarity: RARE\nGale Shell\nTrailblazer Armour\nUnique ID: 11aa\nItem Level: 80\nQuality: 20\nSockets: S S\nRune: Iron Rune\nRune: Body Rune\nLevelReq: 59\nImplicits: 4\n{enchant}{rune}16% increased Armour, Evasion and Energy Shield\n{enchant}{rune}+30 to maximum Life\n{enchant}{rune}Bonded: +20 to maximum Life\n{enchant}{rune}Bonded: +20 to maximum Mana\n60% increased Armour and Evasion\n+75 to maximum Life\n+22% to Fire Resistance\n"),
    "runa-maca-jogo": ("Weapon 1", game(
        "Rare", "Ember Maul", "Morning Star",
        "Quality: +20% (augmented)", "Sockets: S S", "Item Level: 70",
        "32% increased Physical Damage (rune)\nBonded: 20% increased effect of Fully Broken Armour (rune)",
        "50% increased Physical Damage\n+20 to Strength")),
    "runa-elmo-jogo": ("Helmet", game(
        "Rare", "Mind Cage", "Hallowed Crown",
        "Quality: +20% (augmented)", "Sockets: S", "Item Level: 70",
        "+12% to Fire Resistance (rune)",
        "+40 to maximum Life")),
    "runa-botas-jogo": ("Boots", game(
        "Rare", "Ash Tread", "Bastion Sabatons",
        "Quality: +20% (augmented)", "Sockets: S S", "Item Level: 70",
        "+14% to Fire Resistance (rune)\n18% increased Armour, Evasion and Energy Shield (rune)",
        "+40 to maximum Life")),
    "runa-luvas-pob": ("Gloves", "Rarity: RARE\nStone Grip\nOrnate Cuffs\nUnique ID: 22bb\nItem Level: 80\nQuality: 20\nSockets: S S\nRune: Greater Iron Rune\nRune: Greater Iron Rune\nLevelReq: 59\nImplicits: 0\n+44 to maximum Life\n"),
}


def squire_items() -> dict[str, tuple[str, str]]:
    """Os seis itens do Summon Squire (formato do jogo) e os do jogador de squire.xml (formato do PoB)."""
    out = {}
    companion = json.loads((CALC / "oracle" / "builds" / "squire-companion.json").read_text(encoding="utf-8"))
    for n, it in enumerate(companion["companion"]["items"], 1):
        title = it["text"].split("\n")[1]
        out[f"squire-{n}-{re.sub(r'[^a-z]+', '-', title.lower()).strip('-')}"] = (it["slot"], it["text"])
    xml = (CALC / "oracle" / "builds" / "squire.xml").read_text(encoding="utf-8")
    slots = dict(re.findall(r'<Slot[^>]*itemId="(\d+)"[^>]*name="([^"]+)"', xml)) | {i: n for n, i in re.findall(r'<Slot[^>]*name="([^"]+)"[^>]*itemId="(\d+)"', xml)}
    for item_id, body in re.findall(r'<Item id="(\d+)"[^>]*>(.*?)</Item>', xml, flags=re.S):
        text = html.unescape("\n".join(l.strip() for l in body.split("\n") if l.strip() and "<" not in l)) + "\n"
        slot = slots.get(item_id)
        if not slot or slot.startswith(("Flask", "Charm")) or "Jewel" in slot or "Swap" in slot:
            continue
        title = text.split("\n")[1]
        out[f"knight-{item_id}-{re.sub(r'[^a-z]+', '-', title.lower()).strip('-')}"] = (slot, text)
    return out


def all_items() -> dict[str, tuple[str, str]]:
    return {**WHITES, **RARES, **RUNES, **squire_items()}


if __name__ == "__main__":
    for name, (slot, text) in all_items().items():
        print(f"== {name} [{slot}]\n{text}")
