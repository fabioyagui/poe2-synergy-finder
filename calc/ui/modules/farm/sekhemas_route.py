"""Stable room positions and lookahead. All coordinates are fractions of the client."""
from .sekhemas_plan import plan


def _near(a, b, step, aspect, tolerance=.22):
    return bool(a and b and abs(a[0]-b[0])*aspect < step*tolerance and abs(a[1]-b[1]) < step*tolerance)


def _boss(rows):
    return len(rows) == 1 and bool(rows[0].get("room")) and not rows[0]["room"].endswith(" Trial")


def _known(row, vision=None):
    v = vision or {}
    return (row.get("visible") is not False
            and (bool(row.get("room")) or v.get("hiddenRoom", False))
            and (row.get("affliction") != "?" or v.get("hiddenAffliction", False))
            and (bool(row.get("reward")) or v.get("hiddenReward", False)))


def _better(previous, latest):
    # A single missed text line must not erase a known penalty.
    if previous and not latest.get("room") and previous.get("room"):
        return previous
    if not previous or previous.get("room") != latest.get("room"):
        return latest
    if previous.get("affliction") not in ("", "?", None) and not latest.get("affliction"):
        return previous
    if _known(previous) and not _known(latest):
        return previous
    return latest


def _follow_board(old, new, step, aspect):
    """The parchment slides sideways when another panel opens. Translate the
    whole graph together, including remembered tooltips and the last path."""
    if "center" not in old or "center" not in new:
        return old
    dx = new["center"] - old["center"]
    if abs(dx)*aspect < step*.12:
        return old

    def move(p):
        return [round(p[0]+dx, 4), p[1]] if p else p
    shifted = dict(old, center=new["center"], origin=move(old.get("origin")),
                   edges=[[move(a), move(b)] for a, b in old.get("edges", [])])
    for key in ("nodes", "future"):
        shifted[key] = [move(p) for p in old.get(key, [])]
    for key in ("memory", "options", "preview", "lastPlan", "previousPlan"):
        if old.get(key):
            shifted[key] = [dict(r, pos=move(r.get("pos"))) for r in old[key]]
    return shifted


def _advance(old, new, step, aspect):
    # A tooltip can hide the *whole* next fork in the first frame. Keep
    # downstream branches and their descriptions. Only the new gold exits
    # qualify as choices. Never promote a previously seen room on its own.
    nodes = new["nodes"]
    x = nodes[0][0]
    origin = new.get("origin")
    prev = next((r for r in old.get("options", []) if _near(origin, r.get("pos"), step, aspect, .35)), None)
    history = [*old.get("history", [])]
    if prev:
        history.append({k: prev[k] for k in ("room", "reward", "affliction") if k in prev})
    plan = old.get("lastPlan", old.get("previousPlan", []))
    if plan and origin and not _near(origin, plan[0].get("pos"), step, aspect, .36):
        plan = []  # The player took another branch.
    memory = [r for r in old.get("memory", old.get("preview", []))
              if r.get("pos") and (r["pos"][0]-x)*aspect > -step*.36
              and not any(_near(r["pos"], p, step, aspect) for p in old.get("nodes", []))]
    return dict(column=new["column"], memory=memory, history=history[-7:],
                previousPlan=[r for r in plan if r.get("pos") and (r["pos"][0]-x)*aspect > -step*.36],
                edges=[(a,b) for a,b in old.get("edges", []) if (a[0]-x)*aspect > -step*.36])


def accumulate(old, new):
    if new["kind"] != "rooms" or new.get("manual"):
        return new
    step, aspect = new.get("step", .107), new.get("aspect", 1.78)
    if old.get("kind") != "rooms" or old.get("manual"):
        old = {}
    current = new.get("column")
    if (abs(old.get("step", step)-step) > .07*step
            or abs(old.get("aspect", aspect)-aspect) > .02
            or new.get("hud", {}).get("floor") and old.get("hud", {}).get("floor") not in (None, new["hud"]["floor"])):
        old = {}
    if new.get("pinned") or _boss(new["options"]):
        return new
    if old.get("pinned") or _boss(old.get("options", [])):
        if not new["options"] and not new.get("nodes"):
            return {**old, "cards": new.get("cards", []), "cursor": new.get("cursor")}
        old = {}
    old = _follow_board(old, new, step, aspect)
    previous = old.get("column")
    if current is not None and previous is not None and current != previous:
        if current < previous:
            # A tooltip can expose only a completed column. A floor change
            # or an altar visit clears this memory in the reader.
            return {**old, "cards": new.get("cards", []), "cursor": new.get("cursor")}
        old = _advance(old, new, step, aspect) if current == previous+1 and new.get("nodes") else {}
    out = dict(new, column=current if current is not None else old.get("column"),
               water=new.get("water") if new.get("water") is not None else old.get("water"))
    for key in ("history", "previousPlan", "lastPlan"):
        if old.get(key):
            out[key] = old[key]
    if "center" in old:
        out["center"] = old["center"]
    nodes = []
    future = []
    edges = []
    def snap(p, pool, tol=.22):
        return next((q for q in pool if _near(p, q, step, aspect, tol)), None)

    # Quantize to the first sighting of each circle. Never use cursor coords as
    # a marker or remove other choices just because a card is covering them.
    for frame in (old, new):
        for name, pool in (("nodes", nodes), ("future", future)):
            for p in frame.get(name, []):
                if not snap(p, pool):
                    pool.append(p)
    # Expand cached links only from exits that are actually visible now.
    graph = old.get("edges", []) + new.get("edges", [])
    for a, b in sorted(graph, key=lambda edge: edge[0][0]):
        if snap(a, nodes+future) and not snap(b, future) and b[0] > a[0]:
            future.append(b)
    for a, b in graph:
        a, b = snap(a, nodes+future), snap(b, future)
        if a and b and b[0] > a[0] and [a, b] not in edges:
            edges.append([a, b])
    nodes.sort(key=lambda p: p[1])
    out.update(nodes=nodes, future=future, edges=edges)
    out["origin"] = old.get("origin") or new.get("origin")
    memory = []
    for frame in (old, new):
        for row in frame.get("memory", frame.get("options", []) + frame.get("preview", [])):
            p = row.get("pos")
            if not p:
                continue
            center = snap(p, nodes+future, .35) or p
            prev = next((r for r in memory if _near(center, r["pos"], step, aspect, .32)), None)
            if prev:
                memory.remove(prev)
            memory.append(dict(_better(prev, row), pos=center))
    out["memory"] = memory[-36:]
    out["options"] = [r for r in memory if r["pos"] in nodes or "nodes" not in new and not new.get("step")]
    out["options"].sort(key=lambda r: r["pos"][1])
    out["preview"] = [r for r in memory if r["pos"] in future]
    # A single choice seen under a tooltip needs a clear frame before we
    # can rule out a second, occluded choice. Keep the survey across hovers.
    out["survey"] = (new.get("survey", False) or old.get("survey", False) or bool(old.get("nodes") and not old.get("cards"))
                     or bool(new.get("nodes") and not new.get("cards")))
    if old.get("hud"):
        out["hud"] = {**old["hud"], **new.get("hud", {})}
    return out


def _warning(v, en):
    labels = []
    if v.get("hiddenAll"):
        labels.append("room details hidden" if en else "salas ocultas")
    else:
        if v.get("hiddenRoom"):
            labels.append("type hidden" if en else "tipo oculto")
        if v.get("hiddenReward"):
            labels.append("reward hidden" if en else "recompensa oculta")
        if v.get("hiddenAffliction"):
            labels.append("penalty hidden" if en else "aflição oculta")
    if v.get("shorter"):
        labels.append("one less room visible" if en else "uma sala a menos de alcance")
    if v.get("randomRoom"):
        labels.append("you may be diverted" if en else "o destino pode mudar")
    return " · ".join(filter(None, [", ".join(v.get("names", [])), ", ".join(labels)]))


def decision(state, reading, result):
    rows = result["rooms"]
    nodes = reading.get("nodes", [])
    manual = reading.get("manual")
    fixed = manual or reading.get("pinned") or _boss(rows)
    total = len(rows) if fixed else len(nodes)
    if total == 1 and not (fixed or reading.get("survey")) and reading.get("cards"):
        total = None
    v = result.get("vision", {})
    en = state.get("lang") == "en"
    limited = any(v.get(k) for k in ("hiddenRoom", "hiddenReward", "hiddenAffliction"))
    ready = bool(rows and total == len(rows) and all(
        _known(r, v) or (manual or _boss(rows)) and r.get("visible") is not False and
        r.get("affliction") != "?" and r.get("room") for r in rows))
    route = []
    if ready and not fixed and reading.get("edges"):
        route = _ahead(state, rows, reading, v)
    prior = reading.get("previousPlan", [])
    warning = _warning(v, en)
    # Separate a structural recommendation from an OCR confirmation. A
    # forced exit, for example, does not mean its reward has been read.
    action, hint, target = "", "", None
    if not fixed and total == 1:
        action, target = "only", nodes[0]
        hint = ("Only one exit. Take it." if en else "Só há uma saída. Siga por ela.")
    elif not fixed and v.get("hiddenAll"):
        saved = next((p for p in nodes if prior and _near(p, prior[0].get("pos"),
                      reading.get("step", .107), reading.get("aspect", 1.78), .35)), None)
        if saved:
            action, target = "saved", saved
            hint = ("Follow the previously read route." if en else "Siga a rota lida antes da perda de visão.")
        else:
            counts = [sum(a == p for a, _ in reading.get("edges", [])) for p in nodes]
            if counts and min(counts) > 0 and max(counts) > min(counts):
                action, target = "branches", nodes[counts.index(max(counts))]
                hint = ("Take the branch with more visible exits." if en else "Prefira o ramo com mais saídas visíveis.")
            else:
                action = "any" if total and total > 1 else "hidden"
                hint = ("No visible advantage. Take any available exit." if en else
                        "Sem vantagem visível. Siga por qualquer saída disponível.")
    elif ready and not fixed and len(rows) > 1 and len({r["score"] for r in rows}) == 1 and not route:
        action = "any"
        hint = ("The visible choices tie. Take any exit." if en else "Empate pelo que está visível. Qualquer saída serve.")
    elif limited and not ready and not fixed:
        hint = ("Compare only the visible details. If identical, take either exit." if en else
                "Compare só o que aparece. Se for igual, qualquer saída serve.")
    if action in ("any", "saved", "hidden", "branches"):
        ready, route = False, []
    return dict(expected=total, complete=ready, confirmed=rows[0]["index"] if ready else None,
                route=route, partial=not ready, action=action, hint=hint, target=target, warning=warning,
                previousPlan=prior if ready else reading.get("lastPlan", prior), history=reading.get("history", []))


def remember_plan(board, view):
    """Only replace the itinerary with a complete decision for this column."""
    if view.get("kind") != "rooms" or board.get("manual") or board.get("pinned"):
        return
    choice = view.get("confirmed")
    if choice is not None:
        path = [next(r for r in view["rooms"] if r["index"] == choice), *view["route"]]
        board["lastPlan"] = [{k: r[k] for k in ("pos", "room", "reward", "affliction") if k in r} for r in path]
    elif view.get("action") == "any":
        board.pop("lastPlan", None)


def _ahead(state, rows, reading, vision):
    """Only follow visible links to identified rooms. Discount later rewards.
    Compare known routes at equal depth, so inspecting one side cannot by
    itself overturn a safe immediate choice."""
    lookup = {tuple(r["pos"]): r for r in reading.get("preview", []) if r.get("pos") and _known(r, vision)}
    children = {}
    for a, b in reading["edges"]:
        if tuple(b) in lookup:
            children.setdefault(tuple(a), []).append(lookup[tuple(b)])
    def paths(r, level, active):
        if not level or not children.get(tuple(r["pos"])):
            return 0, []
        bad = active.get("afflictions", [])
        if r.get("affliction"):
            bad = [*bad, r["affliction"]]
        nxt = {**active, "afflictions": bad}
        ranked = plan(nxt, children[tuple(r["pos"])])["rooms"]
        candidates = []
        for child in ranked:
            if not _known(child, vision):
                continue
            value, tail = paths(child, level-1, nxt)
            candidates.append((child["score"] + .55*value, [child, *tail]))
        return max(candidates, key=lambda t: t[0], default=(0, []))
    plans = {r["index"]: paths(r, 5, state)[1] for r in rows}
    comparable = min(map(len, plans.values()))
    if comparable:
        for r in rows:
            tail = plans[r["index"]][:comparable]
            bonus = sum(.55**i * child["score"] for i, child in enumerate(tail, 1))
            r["score"] += round(max(-40, min(40, bonus)))
        rows.sort(key=lambda r: -r["score"])
    return plans[rows[0]["index"]]
