"""Currency Exchange prices. Keep each direct market intact across rate changes."""

CHAOS, DIV, EX = "Chaos Orb", "Divine Orb", "Exalted Orb"
# Fixed order also for FX: e.g. Chaos Orb / Divine Orb is always quoted in div per Chaos.
BASES = {DIV: "div", CHAOS: "chaos", EX: "ex"}


def storage_side(sides, side, point):
    """Keep existing buy/sell keys readable, even when the first reading was in Divine."""
    prior = sides.get(side)
    unit = point.get("unit", "div")
    qualified = side + ":" + unit
    if qualified in sides or prior and prior.get("unit", "div") != unit:
        return qualified
    return side


def flip_markets(quotes, excluded=()):
    """Direct readings only. No price conversion, reference quotes or inferred opposite side."""
    out = {}
    for name, sides in quotes.items():
        if name in excluded:
            continue
        for key, point in sides.items():
            side, unit = key.split(":")[0], point.get("unit", "div")
            if side not in ("buy", "sell") or unit not in BASES.values():
                continue
            missing = point.get("none")
            value = None if missing else point.get(unit)
            if not missing and not value:
                continue
            market = out.setdefault(name, {}).setdefault(unit, {})
            if side in market and market[side]["at"] > point["at"]:
                continue
            direct = {"at": point["at"], "price": value}
            if missing:
                direct["none"] = True
            if point.get("far"):
                direct["far"] = True
            # Old books predate independent stock timestamps. Wait for a fresh hover.
            if not missing and point.get("book") and point.get("bookAt"):
                direct.update(book=point["book"], bookAt=point["bookAt"])
            market[side] = direct
    return out


def markets(quotes, rate):
    """Separate actual order books before valuing the Chaos one for calculations."""
    chaos, divine = {}, {}
    for name, sides in quotes.items():
        for key, point in sides.items():
            if point.get("unit", "div") not in ("chaos", "div"):
                continue
            side = key.split(":")[0]
            market = chaos if point.get("unit") == "chaos" else divine
            market.setdefault(name, {})[side] = point
    primary = normalized(chaos, rate)
    # FX pairs are rates, not augment or extractor prices.
    for name in (CHAOS, EX):
        if name in divine and (name not in primary or
                max(p["at"] for p in divine[name].values()) > max(p["at"] for p in primary[name].values())):
            primary[name] = divine[name]
    return primary, divine


CHECKLIST_LIMIT = 32
HISTORY_LIMIT = 120


def record(history, name, side, point):
    """Raw Ange readings only. Track the acquisition side for the extractor and resale for augments."""
    if side.split(":")[0] != ("buy" if name == "Orb of Extraction" else "sell"):
        return
    unit = point.get("unit", "div")
    at, value = point.get("at"), point.get(unit)
    if unit not in ("chaos", "div") or not at or not value or value <= 0 or point.get("none"):
        return
    series = history.setdefault(name, {}).setdefault(unit, [])
    if series:
        last, price = series[-1]
        if at < last or (price == value and at - last < 60):
            return
        if at == last:
            series.pop()
    series.append([at, value])
    del series[:-HISTORY_LIMIT]


def checklist_start(now, resume_since, lifetime):
    """Restore the same checklist after restarting the reader. Never extend quote freshness."""
    if resume_since is None:
        return now
    if type(resume_since) is not int or resume_since <= 0 or resume_since > now:
        raise ValueError("resumeSince")
    return max(resume_since, now - lifetime)


def chaos_rate(quotes, reference):
    """Divines per Chaos. Match the most recent valid in-game rate, otherwise use the local feed."""
    latest = max(quotes.get(CHAOS, {}).values(), key=lambda x: x["at"], default={})
    return latest.get("div") or reference.get(CHAOS)


def normalized(quotes, rate):
    """Expose the existing div API without mutating the saved quotes or converting stock counts."""
    def convert(x):
        if "chaos" not in x:
            return x
        point = {**x, "div": x["chaos"] * rate}
        if "book" in x:
            point["book"] = [[v * rate, stock] for v, stock in x["book"]]
        return point

    result = {}
    for name, sides in quotes.items():
        # Never combine a Chaos bid with a spread from an earlier Divine market.
        latest = max(sides.values(), key=lambda x: x["at"], default={})
        current = {k: convert(x) for k, x in sides.items() if x.get("unit") == latest.get("unit")
                   and (rate or x.get("unit") != "chaos")}
        if current:
            result[name] = current
    return result


def book(rows, price, items):
    """[[preço na moeda da tela por unidade, quantas unidades]] de uma das listas de ofertas; quantas é None quando o estoque não deu para ler. `items`: o estoque
    dela é contado em unidades do item, e não na moeda de cotação."""
    out = []
    for a, b, stock in rows:
        v = price((a, b))
        out.append([v, None if stock is None else int(stock if items else stock / v + 1e-6)])
    return out


def quote(got, settle, at, reference, rate, far_limit):
    """Read both sides in the currency on screen. Divine vs Chaos remains an FX quote."""
    want, have, ratio, tip = got["want"], got["have"], got["ratio"], got.get("offers") or {}
    if want == "" or have == "":
        return "empty", []
    if want is None or have is None:
        return "blind", []
    base = next((n for n in BASES if n in (want, have)), None)
    if base is None or want == have:
        return "other", []
    side, other, name = ("sell", "buy", have) if want == base else ("buy", "sell", want)
    unit = BASES[base]
    tag = {"unit": unit} if base != DIV else {}
    if tip.get("now") == []:
        ratio = "?"
    if ratio is None:
        settle.see((want, have), None, at)
        return "blind", []
    price = lambda r: r[0] / r[1] if side == "sell" else r[1] / r[0]
    # Use the reference solely to flag OCR outliers. The saved quote is native.
    ref = reference.get(name)
    div_rate = 1 if base == DIV else rate if base == CHAOS else reference.get(EX)

    def reading(value, levels):
        point = {**tag, unit: value}
        if ref and div_rate and not 1 / far_limit <= value * div_rate / ref <= far_limit:
            point["far"] = True
        if levels:
            point["book"] = levels
        return point

    rivals = book(tip.get("rivals") or [], price, side == "sell")
    more = []
    if rivals:
        more.append((name, other, reading(rivals[0][0], rivals)))
    elif tip.get("rivals") == []:  # Empty is explicit. Missing/unreadable is not.
        more.append((name, other, {**tag, "none": True}))
    if ratio == "?":
        if not settle.see((want, have), ratio, at, True):
            return "reading", []
        return "none", [(name, side, {**tag, "none": True}), *more]
    point = reading(price(ratio), book(tip.get("now") or [], price, side == "buy"))
    if not settle.see((want, have), ratio, at, bool(point.get("far"))):
        return "reading", []
    return "ok", [(name, side, point), *more]
