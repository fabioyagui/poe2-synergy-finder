"""Private, local trial history. Only normalized game observations reach SQLite."""

import json
import sqlite3
import threading
import time
from collections import Counter
from contextlib import closing
from pathlib import Path

FILE = Path(__file__).resolve().parents[4] / "data/hideout/sekhemas.db"
_SCHEMA = """CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY, started INTEGER NOT NULL, updated INTEGER NOT NULL,
    events TEXT NOT NULL)"""
_ROOM = ("index", "room", "reward", "affliction", "reason", "visible", "exits")
_OFFER = ("index", "name", "amount", "price", "reason", "buy", "visible")
_CACHE = ("name", "key", "rank", "reason", "open", "used", "pending")


def _pledge(reading, view):
    # Keep canonical game phrases and advice only. Never persist the panel,
    # raw OCR, or a selection based on which offers later disappear.
    offers = []
    for row in view.get("offers", reading.get("offers", [])):
        index = row.get("index")
        if type(index) is not int or index < 0:
            continue
        offer = {"index": index}
        for field in ("gain", "cost", "reason"):
            value = row.get(field)
            offer[field] = value[:240 if field == "reason" else 100] if isinstance(value, str) else ""
        action = row.get("action")
        offer["action"] = action if action in ("take", "consider", "skip") else "check"
        offers.append(offer)
    offers.sort(key=lambda r: r["index"])
    complete = bool(view.get("complete") is True and not view.get("partial") and offers and all(
        r["index"] == i and r["gain"] and r["cost"] for i, r in enumerate(offers)))
    pick = view.get("pick")
    if not complete or type(pick) is not int or not 0 <= pick < len(offers):
        pick = None
    hint = view.get("hint")
    return dict(offers=offers, pick=pick, complete=complete,
                hint=hint[:300] if complete and isinstance(hint, str) else "")


def _rows(rows, fields, *, positions=True):
    # Avoid persisting the raw capture, OCR transcripts, window or trial IDs.
    result = []
    for row in rows:
        item = {k: row[k] for k in fields if k in row and type(row[k]) in (str, int, bool, type(None))}
        pos = row.get("pos")
        if positions and pos and len(pos) == 2 and all(0 <= x <= 1 for x in pos):
            item["pos"] = list(pos)
        result.append(item)
    return result


def _event(reading, run, view, floor):
    kind = reading["kind"]
    hud = {**run.get("hud", {}), **reading.get("hud", {})}
    water = reading.get("water", view.get("water"))
    if water is None and kind != "shop":
        water = hud.get("water")
    event = dict(at=int(time.time()), kind=kind, floor=floor, honour=hud.get("current"),
                 maximum=hud.get("maximum"), water=water, rooms=[], confirmed=None,
                 route=[], stock=[], buy=[], chests=[], chosen=None, purchase=None)
    if kind == "rooms":
        col = reading.get("column")
        center = reading.get("center")
        confirmed = view.get("confirmed")
        event.update(column=int(col) if col is not None else None,
                     center=center if type(center) in (float, int) and 0 <= center <= 1 else None,
                     rooms=_rows(view.get("rooms", reading.get("options", [])), _ROOM),
                     confirmed=confirmed if type(confirmed) is int else None,
                     preview=_rows(view.get("preview", reading.get("preview", [])), _ROOM),
                     previousRoutes=[],
                     route=_rows(view.get("route", []), _ROOM))
    elif kind == "pledge":
        event.update(_pledge(reading, view))
    elif kind == "shop":
        event.update(stock=_rows(view.get("stock", reading.get("stock", [])), _OFFER),
                     buy=[i for i in view.get("buy", []) if type(i) is int],
                     partial=bool(reading.get("partial") or view.get("partial")))
    elif kind == "chests":
        rows = view.get("chests", reading.get("chests", []))
        event["chests"] = _rows(rows, _CACHE, positions=False)
        for item, row in zip(event["chests"], rows):
            if type(row.get("id")) is int and row["id"] > 0:
                item["id"] = row["id"]
        uncertain = view.get("chestUncertain", reading.get("chestUncertain", []))
        event["chestUncertain"] = [key for key in ("gold", "silver", "bronze") if key in uncertain]
    return event


def _quality(rows):
    known = sum(bool(r.get("room")) and r.get("visible") is not False and r.get("affliction") != "?" for r in rows)
    details = sum(bool(r.get(k)) for r in rows for k in ("room", "reward", "pos"))
    return known, len(rows), details


def _path(event):
    choice = event["confirmed"]
    if choice is None:
        return []
    return [r for i, r in enumerate(event["rooms"]) if r.get("index", i) == choice] + event["route"]


def _same_path(a, b):
    # The map can slide sideways. A route visits one column per step, so
    # ignore horizontal motion but keep distinct branches with the same reward.
    return len(a) == len(b) and all(
        all(x.get(k) == y.get(k) for k in ("room", "reward", "affliction"))
        and (not x.get("pos") or not y.get("pos") or abs(x["pos"][1] - y["pos"][1]) < .02)
        for x, y in zip(a, b))


def _revise(old, now):
    def quality(event):
        return event["confirmed"] is not None, _quality(event["rooms"]), _quality(event["preview"])

    # A longer route is not a better reading. A newly revealed penalty can
    # justifiably switch the recommendation to a shorter branch.
    if quality(now) < quality(old):
        return old
    # Don't rewrite SQLite just because the board shifted or the lattice fit
    # changed by a fraction of a pixel. A saved center stays paired with its
    # original positions and can still be used to identify the next origin.
    if (old["center"] is not None and now["center"] is not None
            and old["confirmed"] == now["confirmed"]):
        dx = now["center"] - old["center"]
        def unchanged(x, y):
            a, b = x.get("pos"), y.get("pos")
            return (all(x.get(k) == y.get(k) for k in _ROOM) and
                    (a == b or a and b and abs(b[0]-a[0]-dx) < .01 and abs(a[1]-b[1]) < .01))

        if all(len(old[k]) == len(now[k]) and all(unchanged(x, y) for x, y in zip(old[k], now[k]))
               for k in ("rooms", "preview", "route")):
            return old
    before, after = _path(old), _path(now)
    history = old["previousRoutes"]
    if before and not _same_path(before, after):
        if not now["route"] and _same_path(before[:1], after):
            # A covered connection alone is not a reason to erase the route.
            now = dict(now, route=old["route"])
        else:
            history = [*history, before][-8:]
    return dict(now, at=old["at"], chosen=old["chosen"], previousRoutes=history)


def _observe_map(events, now, origin):
    # A merchant or a short HUD reading can occur between consecutive columns.
    col = now["column"]
    maps = [i for i, e in enumerate(events) if e["kind"] == "rooms" and e["floor"] == now["floor"]
            and (col is None or e["column"] is not None)]
    if maps and events[maps[-1]]["column"] == col:
        index = maps.pop()
        events[index] = _revise(events[index], now)
    elif maps and col is not None and col < events[maps[-1]]["column"]:
        # A completed column can briefly light up again under the pointer.
        return
    elif now["rooms"] or col is not None:
        events.append(now)
    if not maps or not origin or col is None or now["floor"] is None:
        return
    prev = events[maps[-1]]
    if prev["column"] != col - 1 or prev["chosen"]:
        return
    x, y = origin
    if prev.get("center") is not None and now.get("center") is not None:
        x += prev["center"] - now["center"]
    matches = [r for r in prev["rooms"] if r.get("pos") and abs(x-r["pos"][0]) < .025
               and abs(y-r["pos"][1]) < .035]
    if len(matches) == 1 and matches[0].get("visible") is not False:
        events[maps[-1]] = dict(prev, chosen=matches[0])


def _complete(event):
    return (not event["partial"] and type(event["water"]) is int and
            all(r.get("name") and type(r.get("price")) is int for r in event["stock"]))


def _purchase(before, after):
    if not _complete(before) or not _complete(after):
        return None
    spent = before["water"] - after["water"]
    old, new = (Counter(r["name"] for r in e["stock"]) for e in (before, after))
    missing = list((old - new).elements())
    if spent <= 0 or len(missing) != 1 or new - old:
        return None
    candidates = [r for r in before["stock"] if r["name"] == missing[0] and r["price"] == spent]
    if len(candidates) == 1 and candidates[0].get("visible") is not False:
        return dict(name=missing[0], price=spent)
    return None


def _observe(events, now, reading):
    kind = now["kind"]
    prev = events[-1] if events else None
    if kind == "rooms":
        _observe_map(events, now, reading.get("origin"))
        return
    if kind == "pledge" and not any(r["gain"] or r["cost"] for r in now["offers"]):
        return
    if prev and prev["floor"] == now["floor"]:
        if kind == "hud":
            return
        if prev["kind"] == kind:
            if kind == "altar":
                return
            if kind == "pledge":
                def sides(event):
                    return [(r["index"], k, r[k]) for r in event["offers"] for k in ("gain", "cost") if r[k]]

                # Never splice a gain from one capture with a cost from another.
                # A partial view can improve, but cannot replace a complete one.
                before, after = sides(prev), sides(now)
                if not now["complete"] and (prev["complete"] or len(after) <= len(before)):
                    return
                if not prev["complete"] or before == after:
                    events[-1] = dict(now, at=prev["at"])
                    return
            if kind == "shop":
                if not _complete(now):
                    return
                if not _complete(prev):
                    events[-1] = dict(now, at=prev["at"])
                    return
                if now["water"] == prev["water"]:
                    # Scrolling can reorder the same stock or reveal a longer page.
                    old, new = (Counter((r["name"], r.get("amount"), r["price"]) for r in e["stock"])
                                for e in (prev, now))
                    if not new - old:
                        return
                    if not old - new:
                        events[-1] = dict(now, at=prev["at"])
                        return
                purchase = _purchase(prev, now)
                if purchase:
                    events[-1] = dict(prev, purchase=purchase)
            if kind == "chests":
                # Never infer opening from a label leaving the camera. Stable
                # ids distinguish two identical caches without screen geometry.
                def contents(event):
                    return Counter((r.get("id"), r["name"], r.get("key"), r.get("open"), r.get("used"), r.get("pending"))
                                   for r in event["chests"])
                if (contents(prev) == contents(now) and
                        prev.get("chestUncertain", []) == now["chestUncertain"]):
                    return
                # The tracked list grows as the player explores a room.
                # Update that list in place, including corrections to 'used'.
                def identities(event):
                    return {(r.get("id"), r["name"]) for r in event["chests"]}
                if (prev["chests"] and all("id" in r for r in prev["chests"]) and
                        identities(prev) <= identities(now)):
                    events[-1] = dict(now, at=prev["at"])
                    return
    events.append(now)


class Diary:
    """Window-to-run associations live in memory only. A new process starts fresh."""

    def __init__(self, path=None):
        self.path = Path(path) if path is not None else FILE
        self._lock = threading.RLock()
        self._sessions = {}

    def _save(self, client, key, events, floor):
        # Publish the in-memory revision only after the transaction commits.
        now = int(time.time())
        payload = json.dumps(events, ensure_ascii=False, separators=(",", ":"))
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path, timeout=.5)) as db, db:
            db.execute(_SCHEMA)
            if key is None:
                key = db.execute("INSERT INTO runs(started,updated,events) VALUES(?,?,?)",
                                 (now, now, payload)).lastrowid
            else:
                db.execute("UPDATE runs SET updated=?,events=? WHERE id=?", (now, payload, key))
        self._sessions[client] = key, events, floor

    def new(self, client):
        with self._lock:
            self._save(client, None, [], None)
            if client is not None:
                self._sessions.pop(None, None)

    def resume_map(self, client, hud, previous_water=None):
        """Explicit hot restart only. Never resume a stale or ambiguous board."""
        with self._lock:
            if self._sessions or not hud.get("maximum") or not hud.get("current"):
                return None
            runs = self.list_runs(1)
            if not runs or not runs[0]["events"] or not 0 <= time.time()-runs[0]["updated"] < 1800:
                return None
            events = runs[0]["events"]
            entry = next((e for e in reversed(events) if e["kind"] != "pledge"), None)
            if not entry or entry["floor"] != events[-1]["floor"] or not 0 <= time.time()-entry["at"] < 1800:
                return None
            # Water can be absent in combat. Use the pre-restart observation
            # only for matching the diary, never as a new HUD reading.
            water = hud.get("water")
            if water is None:
                water = previous_water
            if (entry["kind"] != "rooms" or type(entry.get("column")) is not int or
                    (hud.get("floor") and entry.get("floor") != hud["floor"]) or
                    type(water) is not int or entry.get("water") != water or entry["honour"] != hud["current"] or
                    entry["maximum"] != hud["maximum"]):
                return None
            if entry.get("confirmed") is None:
                # A concealed fork still belongs to the same run. Continue
                # the diary without recovering even a single unverified node.
                self._sessions[client] = runs[0]["id"], events, entry["floor"]
                return None
            rows = [r for r in entry["rooms"] if r.get("pos")]
            if entry.get("center") is None or len(rows) != len(entry["rooms"]) or not _path(entry):
                return None
            self._sessions[client] = runs[0]["id"], events, entry["floor"]
            # Restore text only. The next live board must supply all exits
            # and links before a direction can be drawn on the parchment.
            return dict(kind="rooms", column=entry["column"], center=entry["center"],
                        memory=rows + entry.get("preview", []), lastPlan=_path(entry),
                        options=rows, nodes=[], future=[], edges=[])

    def record(self, client, reading, state, run, view):
        if type(client) is not int or client <= 0 or reading.get("kind") not in (
                "hud", "rooms", "shop", "chests", "altar", "pledge"):
            return
        if reading.get("manual") or any(source.get("source") in ("image", "manual") for source in (reading, view)):
            return
        with self._lock:
            pending = None in self._sessions
            key, previous, known = self._sessions.get(None if pending else client, (None, [], None))
            kind = reading["kind"]
            observed = reading.get("hud", {}).get("floor", run.get("hud", {}).get("floor"))
            if type(observed) is not int or not 1 <= observed <= 4:
                observed = None
            if kind == "hud" and observed is None:
                return
            if kind == "altar":
                observed = None
                if previous and previous[-1]["kind"] != "altar":
                    key, previous, known = None, [], None
            elif known and observed and observed < known:
                key, previous, known = None, [], None
            floor = None if kind == "altar" else observed or known or state.get("floor")
            events = previous.copy()
            _observe(events, _event(reading, run, view, floor), reading)
            if events != previous:
                self._save(client, key, events, observed or known)
                if pending:
                    del self._sessions[None]
            elif not pending and observed and observed != known and key is not None:
                self._sessions[client] = key, events, observed

    def list_runs(self, limit=20):
        with self._lock:
            if not self.path.is_file():
                return []
            with closing(sqlite3.connect(self.path, timeout=.5)) as db:
                db.execute(_SCHEMA)
                rows = db.execute("SELECT id,started,updated,events FROM runs ORDER BY id DESC LIMIT ?",
                                  (max(0, limit),))
                return [dict(id=i, started=start, updated=end, events=json.loads(events))
                        for i, start, end, events in rows]
