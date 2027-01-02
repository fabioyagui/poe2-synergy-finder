"""Last observations for one game window. Nothing is written to disk."""
import time
from uuid import uuid4
from .sekhemas_relic_goal import SIZES, relic_goal


def footprint(item):
    x, y = item["x"], item["y"]
    if type(x) is not int or type(y) is not int or item["base"] not in SIZES:
        raise ValueError
    w, h = SIZES[item["base"]]
    cells = {(x+i, y+j) for i in range(w) for j in range(h)}
    if x < 0 or y < 0 or x+w > 5 or y+h > 4 or {(4, 0), (0, 3)} & cells:
        raise ValueError
    return cells


class Trial:
    def __init__(self):
        self.id = uuid4().hex
        self.hud, self.times = {}, {}
        self.chest_list = {}
        self.cells, self.relics = set(), []
        self.previous = None
        self.seen = self.empty = False
        self.hovered = None
        self.effects = dict(boons=[], afflictions=[], relicEffects=[])

    def put(self, item, manual=False):
        shape = footprint(item)
        mods = item.get("mods", [])
        if (not isinstance(mods, list) or len(mods) > 16 or
                any(not isinstance(s, str) or len(s) > 240 for s in mods)):
            raise ValueError
        relic = dict(x=item["x"], y=item["y"], base=item["base"], manual=manual,
                     name=item["base"] if manual else item.get("name", item["base"]),
                     mods=[s.strip() for s in mods if s.strip()])
        # A second pass over another part of the same item is not another drop.
        for old in self.relics:
            if not shape & footprint(old):
                continue
            if shape == footprint(old) and not manual and (
                    old["manual"] or (not relic["mods"] and old["name"] == relic["name"])):
                return old
            if manual and shape != footprint(old):
                raise ValueError
        self.relics = [r for r in self.relics if not shape & footprint(r)] + [relic]
        self.cells.update(shape)
        self.empty = False
        return relic

    def remove(self, x, y):
        for old in self.relics:
            if (old["x"], old["y"]) == (x, y):
                self.relics.remove(old)
                self.cells.difference_update(footprint(old))
                self.hovered = None
                return
        raise ValueError

    def observe(self, reading):
        now = int(time.time())
        kind = reading["kind"]
        self.hovered = None
        if kind == "altar":
            # A new visit after a floor may have a different set of relics
            # occupying exactly the same cells. Don't reuse the previous rolls.
            if "floor" in self.hud or self.effects["relicEffects"]:
                self.cells.clear()
                self.relics.clear()
                self.previous = None
                self.empty = False
            if self.hud or any(self.effects.values()):
                self.hud.clear()
                self.effects = dict(boons=[], afflictions=[], relicEffects=[])
                self.times.clear()
            self.seen = True
            self.times["altar"] = now
            cells = {tuple(c) for c in reading["cells"]}
            if reading.get("clearGrid"):
                if not cells and self.cells:
                    self.previous = dict(cells=sorted(self.cells), relics=list(self.relics))
                elif cells:
                    self.previous = None
                self.cells = cells
                self.relics = [r for r in self.relics if footprint(r) <= cells]
            else:
                self.cells.update(cells)
            if reading.get("clearGrid") or self.cells:
                self.empty = not self.cells
            if reading.get("relic"):
                self.hovered = self.put(reading["relic"])
            return
        values = dict(reading.get("hud", {}))
        if kind in ("shop", "rooms"):
            if reading.get("water") is not None:
                values["water"] = reading["water"]
            elif kind == "shop":
                self.hud.pop("water", None)
                self.times.pop("water", None)
        if not 0 <= values.get("current", -1) <= values.get("maximum", -1) or not values.get("maximum"):
            values.pop("current", None)
            values.pop("maximum", None)
        self.hud.update(values)
        self.times.update({k: now for k in values})
        for key in self.effects:
            if reading.get(key):
                self.effects[key] = list(reading[key])
                self.times[key] = now

    def snapshot(self):
        pct = None
        if self.hud.get("maximum"):
            pct = round(100*self.hud["current"]/self.hud["maximum"])
        return dict(id=self.id, hud=dict(self.hud), times=dict(self.times), honourPct=pct,
                    stale=time.time()-self.times.get("current", 0) > 90,
                    altar=dict(seen=self.seen, empty=self.empty, cells=sorted(self.cells),
                               goal=relic_goal(self.relics, self.effects["relicEffects"]),
                               relics=sorted(self.relics, key=lambda r: (r["y"], r["x"])),
                               previous=self.previous if self.empty else None, hovered=self.hovered), **self.effects)


def effective(state, run):
    out = dict(state)
    if state.get("honour") is None and not run["stale"]:
        out["honour"] = run["honourPct"]
    if state.get("autoFloor") and "floor" in run["hud"]:
        out["floor"] = run["hud"]["floor"]
    for key in ("boons", "afflictions"):
        out[key] = sorted(set(state[key]) | set(run[key]))
    return out
