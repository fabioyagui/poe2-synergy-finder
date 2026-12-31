"""Currency Exchange prices. Keep direct Chaos quotes intact across Divine rate changes."""

def storage_side(sides, side, point):
    """Keep existing buy/sell keys readable, even when the first reading was in Divine."""
    prior = sides.get(side)
    unit = point.get("unit", "div")
    if prior and prior.get("unit", "div") != unit:
        return side + ":" + unit
    return side


def markets(quotes, rate):
    """Separate actual order books before valuing the Chaos one for calculations."""
    chaos, divine = {}, {}
    for name, sides in quotes.items():
        for key, point in sides.items():
            side = key.split(":")[0]
            market = chaos if point.get("unit") == "chaos" else divine
            market.setdefault(name, {})[side] = point
    primary = normalized(chaos, rate)
    # FX pairs are rates, not augment or extractor prices.
    for name in (CHAOS, "Exalted Orb"):
        if name in divine and (name not in primary or
                max(p["at"] for p in divine[name].values()) > max(p["at"] for p in primary[name].values())):
            primary[name] = divine[name]
    return primary, divine


CHAOS, DIV = "Chaos Orb", "Divine Orb"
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
    """[[preço em divine ou chaos por unidade, quantas unidades]] de uma das listas de ofertas; quantas é None quando o estoque não deu para ler. `items`: o estoque
    dela é contado em unidades do item, e não na moeda de cotação."""
    out = []
    for a, b, stock in rows:
        v = price((a, b))
        out.append([float(f"{v:.5g}"), None if stock is None else int(stock if items else stock / v + 1e-6)])
    return out


def quote(got, settle, at, reference, rate, far_limit):
    """Read both sides in the currency on screen. Divine vs Chaos remains an FX quote."""
    want, have, ratio, tip = got["want"], got["have"], got["ratio"], got.get("offers") or {}
    if want == "" or have == "":
        return "empty", []
    if want is None or have is None:
        return "blind", []
    base = DIV if DIV in (want, have) else CHAOS
    if base not in (want, have) or want == have:
        return "other", []
    side, other, name = ("sell", "buy", have) if want == base else ("buy", "sell", want)
    unit = "chaos" if base == CHAOS else "div"
    tag = {"unit": unit} if base == CHAOS else {}
    if ratio is None and tip.get("now") == []:
        ratio = "?"
    if ratio is None:
        settle.see((want, have), None, at)
        return "blind", []
    price = lambda r: r[0] / r[1] if side == "sell" else r[1] / r[0]
    rivals = book(tip.get("rivals") or [], price, side == "sell")
    more = [(name, other, {**tag, unit: rivals[0][0], "book": rivals})] if rivals else []
    if ratio == "?":
        if not settle.see((want, have), ratio, at, True):
            return "reading", []
        return "none", [(name, side, {**tag, "none": True}), *more]
    value = price(ratio)
    ref = reference.get(name)
    div = value * (rate or 0) if base == CHAOS else value
    far = bool(ref and div) and not 1 / far_limit <= div / ref <= far_limit
    if not settle.see((want, have), ratio, at, far):
        return "reading", []
    point = {**tag, unit: float(f"{value:.5g}")}
    if far:
        point["far"] = True
    if tip.get("now"):
        point["book"] = book(tip["now"], price, side == "buy")
    return "ok", [(name, side, point), *more]
