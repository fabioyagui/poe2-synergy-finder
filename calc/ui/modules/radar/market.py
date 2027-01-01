"""Indícios de procura e compra. Usa o catálogo local e conserva só termos reconhecidos."""
import json
import re
from pathlib import Path

GEAR = Path(__file__).resolve().parents[2] / "data/index/gear.json"
BUY = re.compile(r"\b(?:wtb|buy(?:ing)?|purchas(?:e|ing)|paying|shop(?:ping)? for|want(?:s)?|"
                 r"lf|look(?:s|ing)? for|search(?:es|ing)? for|need(?:s)?|hunting for|trying to get|"
                 r"pick(?:ing)? up|snip(?:e|ing)|procuro|procur(?:a|ando)|quero|precis[oa]|busc(?:o|a|ando)|"
                 r"compr(?:ar|o|ando|a)|pago|atras de|alguem (?:tem|vende))\b")
BOUGHT = re.compile(r"\b(?:bought|purchased|sniped|paid|picked up|comprei|comprou|compramos|paguei|pagou)\b")
SKIP = re.compile(r"\b(?:wts|selling|for sale|vendo|vender|a venda|giveaway|price check|"
                  r"don'?t|doesn'?t|didn'?t|won'?t|not|never|no longer|nao|nunca|nem|"
                  r"should i|why (?:did|would)|did (?:you|he|she)|what (?:is|are|mods?)|quais? mods?)\b")
JEWEL = re.compile(r"\b(?:(?:time[- ]lost|timeless) )?(?:jewels?|joias?|rub(?:y|ies|is?)|sapphires?|"
                   r"safiras?|diamonds?|diamantes?|emeralds?|esmeraldas?)\b")
ITEM = re.compile(r"\b(?:amulets?|rings?|belts?|bows?|quivers?|staves|staff|wands?|sceptres?|weapons?|"
                  r"spears?|crossbows?|quarterstaff|maces?|swords?|shields?|focus|foci|helm(?:et)?s?|"
                  r"gloves?|boots?|chests?|body armou?rs?|flasks?|charms?|runes?|soul cores?|idols?|"
                  r"tablets?|waystones?|logbooks?|maps?|omens?|essences?|catalysts?|relics?|fragments?|"
                  r"breachstones?|splinters?|an(?:el|eis)|amuletos?|cintos?|arcos?|aljavas?|"
                  r"varinhas?|cajados?|armas?|escudos?|elmos?|capacetes?|luvas?|botas?|peitorais?|mapas?)\b")
PRICE = re.compile(r"(?<![\w.,])\d{1,6}(?:[.,]\d{1,3})?\s*(?:div(?:ines?)?|d|ex(?:alts?|alted)?|chaos|"
                   r"espelhos?|mirrors?|vaal|regals?|annuls?)\b(?!\s*(?:/|per |por )\s*h)")
VALUE = r"(?<![\w.])[+-]?\d{1,5}(?:[.,]\d{1,2})?%?\+?\s*(?:(?:increased|more|to|de|ao|max(?:imum)?) )*"
STAT = re.compile(r"(?:" + VALUE + r")?\b(?:"
                  r"crit(?:ical)?(?: hit| strike)? (?:damage(?: bonus)?|dmg|multi(?:plier)?|chance|bonus)|"
                  r"(?:dano|chance de acerto|chance de) critico|crit(?:ical)?|"
                  r"(?:cast|attack|move(?:ment)?|skill|projectile|reload|action) speed|ias|ms|"
                  r"velocidade de (?:ataque|movimento|conjuracao)|"
                  r"mana regen(?:eration)?|(?:max(?:imum)? )?(?:energy shield|es|life|mana|spirit|rage|vida|escudo de energia|espirito)|"
                  r"(?:item )?rarity(?: of items found)?|raridade|iir|iiq|(?:item )?quantity|"
                  r"(?:all )?(?:(?:spell|melee|projectile|minion|fire|cold|lightning|chaos|attack) )?"
                  r"(?:skill levels?|skills?|spells?|gem levels?|gems?|niveis? de gemas?)|"
                  r"(?:spell|fire|cold|lightning|chaos|elemental|phys(?:ical)?|projectile|attack|melee|"
                  r"minion|area|totem|poison|dot) (?:damage|dmg|pen(?:etration)?)|"
                  r"(?:dano de (?:fogo|gelo|raio|caos|minions|magia)|dano fisico)|"
                  r"(?:(?:all|elemental|chaos|fire|cold|lightning|max) )?res(?:ists?|istances?)?|"
                  r"(?:strength|dexterity|intelligence|str|dex|int|(?:all )?attributes|atributos|forca|destreza|inteligencia)|"
                  r"(?:cooldown recovery(?: rate)?|cdr|aoe|area of effect|chain|pierce|fork|proj(?:ectiles?)?|"
                  r"additional projectiles?|sockets?|corrupted|implicit|block(?: chance)?|evasion|armou?r|"
                  r"accuracy|leech|stun threshold|magnitude of ailments|ailment magnitude|"
                  r"pack size|rare monsters?|magic monsters?|effect of (?:small )?passives?|"
                  r"chance to (?:poison|bleed|shock|ignite|freeze)|skill effect duration))\b")


def catalog(normalize):
    try:
        index = json.loads(GEAR.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        index = {}
    jewels = {"Ruby", "Emerald", "Sapphire", "Diamond", "Timeless Jewel"}
    names = {"The Adorned": True, "Grand Spectrum": True, "Heroic Tragedy": True,
             "Controlled Metamorphosis": True, "Headhunter": False}
    for base in index.get("bases", []):
        if base.get("t") == "Jewel":
            jewels.add(base["n"])
        elif " " in base["n"]:
            names[base["n"]] = False
    for unique in index.get("uniques", []):
        names[unique["n"]] = unique["b"] in jewels
    return {normalize(name): (name, is_jewel) for name, is_jewel in names.items()}


def purchase(line, catalog, find, gems, mech, strat, build):
    bought = BOUGHT.search(line)
    if not (bought or BUY.search(line)) or SKIP.search(line) or (bought and "?" in line):
        return
    line = re.sub(r"https?://\S+|@\w+", "", line)
    if not (BOUGHT.search(line) if bought else BUY.search(line)):
        return
    named = find(line, catalog)
    jewel, item = JEWEL.search(line), ITEM.search(line)
    unique = False
    if named and (named[0][1] or not jewel):
        name, is_jewel = named[0]
        unique = True
    elif jewel or item:
        name, is_jewel = (jewel or item)[0], bool(jewel)
    else:
        name, is_jewel = "", False
    mods = list(dict.fromkeys(" ".join(m[0].split()) for m in STAT.finditer(line)))[:5]
    price = PRICE.search(line)
    context = list(dict.fromkeys(mech.findall(line)))[:2] + find(line, gems)[:2]
    if not context:
        cue = strat.search(line) or build.search(line)
        if cue:
            context.append(cue[0])
    if not name and len(mods) < 2:
        return
    if not (mods or unique or price or context or is_jewel):
        return
    return dict(item=name, jewel=is_jewel, mods=mods, price=price[0] if price else "",
                intent="bought" if bought else "seeking", context=" + ".join(context))
