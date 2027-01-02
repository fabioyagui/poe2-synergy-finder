"""English tooltips over a detected Trial Map, using its existing OCR pass."""
import re
import unicodedata

from .sekhemas_relic_goal import relic_quantity
from .sekhemas_plan import AFFLICTIONS, BOONS, ROOMS


def _key(text):
    return re.sub("[^a-z]", "", text.lower())


# ClientStrings: RelicEffectsHoverTitle and SanctumBuffsPopupTitle*.
# A bare name, "Boon: ..." or "Afflicts you with ..." is never evidence.
_HEADINGS = {
    "reliceffects": "relicEffects",
    "activemajorboons": "boons", "activeminorboons": "boons",
    "activemajorafflictions": "afflictions", "activeminorafflictions": "afflictions",
}
_STOP = {*_HEADINGS, "activepledges", "purchase", "merchant", *map(_key, ROOMS)}
_NAMES = {
    "boons": {_key(n): n for n in BOONS if n != "Restore Honour"},
    "afflictions": {_key(n): n for n in AFFLICTIONS},
}


# English Sanctum modifiers. Require a whole line, including any number.
# Keep the displayed value, sign and wording for the planner.
_STAT = re.compile("|".join((
    r"[+-]?#% to (?:maximum )?Honour Resistance",
    r"[+-]?#% to all (?:maximum )?Resistances",
    r"#% (?:increased|reduced) (?:maximum (?:Honour|Life|Energy Shield)|Honour restored|"
    r"Movement Speed|Armour(?:, Evasion and Energy Shield)?|Evasion Rating|Merchant Prices|"
    r"Slowing Potency of Debuffs on You|quantity of (?:Keys|Relics) dropped by Monsters)",
    r"#% additional Physical Damage Reduction",
    r"Hits against you have #% reduced Critical Damage Bonus",
    r"[+-]?#(?:\.\d+)? metres? to Dodge Roll distance",
    r"(?:Bosses|(?:Rare )?Monsters|Traps) (?:take|deal) #% (?:increased|reduced) Damage",
    r"Monsters have #% (?:increased|reduced) Attack, Cast and Movement Speed",
    r"#% (?:increased )?chance to avoid Honour loss from Enemy (?:Melee |Projectile )?Hits"
    r"(?: if you['’]ve been Hit Recently)?",
    r"#% chance to Avoid gaining an Affliction",
    r"#% chance if you were to lose all your Honour to have 1 Honour instead",
    r"#% chance for each of your Keys to upgrade on completing a Floor",
    r"When you gain a Key,? #% chance to gain another",
    r"(?:Fountains|Monsters) have #% chance to (?:grant|drop) double Sacred Water",
    r"Gain # Sacred Water (?:when you complete a Room|at the start of the Trial)",
    r"Restore # Honour on (?:killing a Boss|venerating a Maraketh Shrine|picking up a Key|room completion)",
    r"(?:An additional Room is|# additional Rooms? are) revealed on the Trial Map",
    r"The Merchant has (?:an|#) additional Choices?",
    r"Zarokh, the Temporal (?:(?:deals|takes) #% more Damage|drops (?:Temporalis|Blessed Bonds|"
    r"Against the Darkness|an additional Barya|Sekhema['’]s Resolve|Sandstorm Visage))",
    r"Cannot restore Honour|Cannot have Boons|Maximum Honour is 1|Rooms are unknown on the Trial Map",
    r"Your Armour, Evasion and Energy Shield are zero|Damage taken cannot be Absorbed",
)).replace("#", r"[0-9]{1,4}"), re.I)


def _effect(kind, text):
    if kind == "relicEffects":
        text = re.sub(r"(?<=\d) %", "%", text)
        return text if _STAT.fullmatch(text) else relic_quantity(text)
    name = text.partition(":")[0]
    return _NAMES[kind].get(_key(name))


def _rows(lines, width, height):
    """Rejoin nearby fragments split by Windows OCR, keeping adjacent cards apart."""
    groups = []
    for t, x, y, w, h in sorted(lines, key=lambda r: r[2] + r[4]/2):
        if not (0 <= x < width and 0 <= y < height and .006*height <= h <= .045*height):
            continue
        mid = y + h/2
        if not groups or mid - groups[-1][0] > .45*h:
            groups.append((mid, []))
        groups[-1][1].append((x, x+w, " ".join(unicodedata.normalize("NFKC", t).split())))
    rows = []
    for mid, parts in groups:
        for x, right, text in sorted(parts):
            if rows and mid == rows[-1][0] and 0 <= x - rows[-1][2] <= .025*height:
                _, x, _, prev = rows.pop()
                text = prev + " " + text
            rows.append((mid, x, right, text))
    return [(mid, x, (x+right)/2, text) for mid, x, right, text in rows]


def read_effects(lines, width, height):
    """Return only confirmed observations. A missing panel must not clear state."""
    rows = _rows(lines, width, height)
    found = {}
    for i, (top, left, center, heading) in enumerate(rows):
        kind = _HEADINGS.get(_key(heading))
        if not kind:
            continue
        previous, last = [], top
        for y, x, cx, text in rows[i+1:]:
            # The panel can be centred over the icon or aligned to its left edge.
            if y - last > .10*height:
                break
            if y - top < .008*height or min(abs(x-left), abs(cx-center)) > .14*height:
                continue
            if _key(text) in _STOP or text.lower().startswith(("afflicts ", "awards ", "boon:")):
                break
            if y - last > .04*height:
                previous = []
            value = _effect(kind, text)
            if not value and previous:
                value = _effect(kind, previous[-1] + " " + text)
            if not value and kind == "relicEffects" and len(previous) == 2:
                value = relic_quantity(" ".join([*previous, text]))
            if value and value not in found.setdefault(kind, []):
                found[kind].append(value)
            previous, last = ([] if value else previous[-1:] + [text]), y
    return found
