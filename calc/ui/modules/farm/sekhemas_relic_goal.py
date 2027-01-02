"""One reading per altar footprint. Only the quantity suffix counts towards 234%."""
import re
from collections import Counter

SMALL = ("Seal Relic", "Urn Relic")
# Largura e altura de cada base. O item não pode girar no altar.
SIZES = {
    "Urn Relic": (1, 2), "Amphora Relic": (1, 3), "Vase Relic": (1, 4),
    "Seal Relic": (2, 1), "Coffer Relic": (2, 2), "Tapestry Relic": (3, 1),
    "Incense Relic": (4, 1),
}

_QUANTITY = "increased quantity of Relics dropped by Monsters"


def relic_quantity(text):
    """O altar e o mapa usam a mesma frase. Só corrigir espaços, nunca dígitos."""
    number, percent, label = text.partition("%")
    if not percent or not re.fullmatch(r"\+?\s*[0-9]{1,4}", number.strip()):
        return None
    if "".join(label.split()).casefold() != _QUANTITY.replace(" ", "").casefold():
        return None
    return "".join(number.split()) + "% " + (_QUANTITY.upper() if label.isupper() else _QUANTITY)


def _roll(text):
    line = relic_quantity(text)
    return int(line.partition("%")[0]) if line else None


# Recognise competing suffixes even if the OCR missed the prefix. A lone
# prefix cannot rule out a cropped quantity line.
_OTHER = re.compile(
    r"\d+% increased quantity of keys dropped by monsters|"
    r"\+?\d+% to honour resistance|"
    r"(?:fountains|monsters) have \d+% chance to (?:grant|drop) double sacred water|"
    r"\+?\d+(?:\.\d+)? metres? to dodge roll distance|"
    r"\d+% reduced slowing potency of debuffs on you|"
    r"hits against you have \d+% reduced critical damage bonus", re.I)


def _lines(lines):
    for text in lines:
        yield re.sub(r"\s+%", "%", " ".join(text.split()))


def _quantity(item):
    if item["base"] not in SMALL:
        return 0  # no eligible suffix on this base
    lines = list(_lines(item["mods"]))
    matches = [v for line in lines if (v := _roll(line)) is not None]
    competing = any(_OTHER.fullmatch(line) for line in lines)
    if len(matches) == 1 and 6 <= matches[0] <= 20 and not competing:
        return matches[0]
    if matches or any("relic" in line.lower() for line in lines):
        return None
    if competing or (item.get("manual") and lines):
        return 0
    return None


def _layouts(free):
    """Cover the 18 unlocked cells without rotating a relic or crossing a corner."""
    if not free:
        yield ()
        return
    x, y = min(free, key=lambda p: (p[1], p[0]))
    for base, neighbour in zip(SMALL, ((x+1, y), (x, y+1))):
        if neighbour in free:
            for rest in _layouts(free - {(x, y), neighbour}):
                yield ((x, y, base), *rest)


_CELLS = {(x, y) for x in range(5) for y in range(4)} - {(4, 0), (0, 3)}
_ALL = tuple(_layouts(_CELLS))
_DEFAULT = next(layout for layout in _ALL if all((base == SMALL[0]) == (y in (0, 3))
                                                 for x, y, base in layout))


def _fit(perfect):
    # Reuse good relics even if they are in a different valid arrangement.
    # Minimise moves and prefer the standard four Seals on ties.
    inventory = Counter(base for x, y, base in perfect)

    def score(layout):
        total = Counter(base for x, y, base in layout)
        return sum((inventory & total).values()), len(perfect.intersection(layout)), layout == _DEFAULT

    return max(_ALL, key=score)


def relic_goal(relics, effects):
    parts, perfect = [], set()
    covered = 0
    for item in relics:
        x, y, base = item["x"], item["y"], item["base"]
        q = _quantity(item)
        if q == 20:
            perfect.add((x, y, base))
        w, h = SIZES[base]
        if q is not None:
            covered += w*h
        parts.append(dict(x=x, y=y, w=w, h=h, base=base, pos="ABCDE"[x]+str(y+1), value=q,
                          action="read" if q is None else "keep" if q == 20 else "swap"))

    full = covered == len(_CELLS)
    # Don't move the example or prescribe a shopping list while a tooltip is missing.
    layout = _fit(perfect) if full else _DEFAULT
    need = Counter(b for x, y, b in layout) - Counter(b for x, y, b in perfect)
    for row in parts:
        if full and row["action"] == "keep" and (row["x"], row["y"], row["base"]) not in layout:
            row["action"] = "move"
    parts.sort(key=lambda r: (r["value"] if r["value"] is not None else -1, r["y"], r["x"]))
    total = sum(row["value"] or 0 for row in parts)
    reported = {v for line in effects if (v := _roll(line)) is not None and v <= 234}
    return dict(parts=parts, covered=covered, full=full, total=total, perfect=len(perfect),
                projected=round(total*1.3, 1), observed=reported.pop() if len(reported) == 1 else None,
                target=[dict(x=x, y=y, base=b) for x, y, b in layout], need=dict(need) if full else None)
