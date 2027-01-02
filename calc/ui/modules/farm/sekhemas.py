"""Private, opt-in altar, trial, room and merchant guidance for the local Hideout."""
import atexit
import json
import os
from pathlib import Path
import secrets
import subprocess
import threading
import time

from .sekhemas_plan import AFFLICTIONS, BOONS, REWARDS, ROOMS, plan
from .sekhemas_run import Trial, effective

HERE = Path(__file__).resolve().parent
EXE = HERE.parents[3] / "overlay/node_modules/electron/dist/electron.exe"
BASE = "/local/farm/sekhemas"
CATALOG = {key: sorted(table) for key, table in (
    ("rooms", ROOMS), ("rewards", REWARDS), ("afflictions", AFFLICTIONS), ("boons", BOONS))}
DEFAULTS = dict(goal="farm", floor=1, autoFloor=True, honour=None, water=None, boons=[], afflictions=[], lang="pt")


def _number(n, limit=99999):
    if n is None or n == "":
        return None
    if type(n) is not int or not 0 <= n <= limit:
        raise ValueError
    return n


def settings(data):
    if not isinstance(data, dict):
        raise ValueError
    state = {**DEFAULTS, **{k: data[k] for k in DEFAULTS if k in data}}
    if state["goal"] not in ("farm", "safe", "speed", "nohit", "relics") or state["lang"] not in ("pt", "en"):
        raise ValueError
    if type(state["autoFloor"]) is not bool:
        raise ValueError
    state["floor"] = _number(state["floor"], 4) or 1
    state["honour"] = _number(state["honour"], 100)
    state["water"] = _number(state["water"])
    for key in ("boons", "afflictions"):
        if not isinstance(state[key], list) or len(state[key]) > 60:
            raise ValueError
        state[key] = [n for n in CATALOG[key] if n in state[key] and n != "Restore Honour"]
    return state


def manual(data):
    rows = data["rows"]
    if not isinstance(rows, list) or len(rows) > 12 or not all(isinstance(r, dict) for r in rows):
        raise ValueError
    if data["kind"] == "shop":
        offers = [dict(name=r["name"], price=_number(r.get("price")), amount=_number(r.get("amount")))
                  for r in rows if isinstance(r["name"], str) and 0 < len(r["name"]) <= 64]
        if len(offers) != len(rows):
            raise ValueError
        return dict(kind="shop", water=_number(data.get("water")), stock=offers,
                    partial=any(r["price"] is None for r in offers))
    if data["kind"] != "rooms":
        raise ValueError
    options = []
    for row in rows:
        if (row["room"] not in ROOMS or (row["reward"] and row["reward"] not in REWARDS)
                or row["affliction"] not in ("", "?") and row["affliction"] not in AFFLICTIONS):
            raise ValueError
        options.append({k: row[k] for k in ("room", "reward", "affliction")} | {"exits": _number(row.get("exits"), 5)})
    return dict(kind="rooms", options=options)


def accumulate(old, new):
    """Remember successive hovers only within this decision. Pinned cards are already a set."""
    if (new["kind"] != "rooms" or old.get("kind") != "rooms" or new.get("pinned")
            or (new.get("column") is not None and old.get("column") not in (None, new["column"]))):
        return new
    if not new["options"]:
        return {**old, "water": new.get("water"), "preview": new.get("preview", []), "nodes": new.get("nodes") or old.get("nodes", [])}
    if old.get("pinned") or any(not row.get("pos") for row in old["options"] + new["options"]):
        return new
    rooms = list(old["options"])
    for row in new["options"]:
        x, y = row["pos"]
        if rooms and abs(rooms[0]["pos"][0] - x) > .032:
            rooms = []
        at = next((i for i, r in enumerate(rooms) if abs(r["pos"][1]-y) < .039), len(rooms))
        rooms[at:at+1] = [row]
    return {**new, "options": rooms[-6:], "column": new.get("column") if new.get("column") is not None else old.get("column")}


def evaluate(state, reading):
    shop = reading.get("kind") == "shop"
    water = reading.get("water")
    if not shop and state.get("water") is not None:
        water = state["water"]
    partial = (water is None or reading.get("partial", False)) if shop else any(
        row.get("affliction") == "?" for row in reading.get("options", ()))
    # The game may have just made everything free for one transaction.
    # Never assume all those zeroes will survive the first purchase.
    if shop and any(r.get("price") == 0 for r in reading.get("stock", ())):
        state = {**state, "boons": [*state.get("boons", []), "Balbala's Gift"]}
    # An unread price could change the whole basket. Do not spend a prior balance.
    result = plan({**state, "water": None if partial and shop else water},
                  reading.get("options", []), reading.get("stock", []))
    return dict(result, water=water, partial=partial, kind=reading.get("kind", ""),
                preview=reading.get("preview", []), nodes=reading.get("nodes", []), lang=state.get("lang", "pt"))


def decode(data):
    import cv2
    import numpy as np
    from PIL import Image
    from io import BytesIO
    with Image.open(BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as check:
        if not (400 <= check.width <= 7680 and 300 <= check.height <= 4320):
            raise ValueError
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError
    return image


class Guide:
    def __init__(self):
        self.lock = threading.RLock()
        self.worker = None
        self.turn = ""
        self.process = None
        self.rect = self.hwnd = None
        self.state = settings({})
        self.reading = {}
        self.version = 0
        self.trials = {}
        self.client = None
        self.status = "off"
        self.source = ""

    def snapshot(self, live=False):
        with self.lock:
            visible = bool(self.turn and self.rect)
            if visible:
                from .sekhemas_windows import foreground
                game = foreground()
                visible = bool(game and game[:2] == (self.hwnd, self.rect))
            info = dict(ok=True, active=bool(self.turn), turn=self.turn, open=visible,
                        rect=self.rect, status=self.status, source=self.source, version=self.version)
            if live and not visible:
                return info
            run = self.trial().snapshot()
            state = effective(self.state, run)
            return {**info, "state": self.state, "run": run, **evaluate(state, self.reading)}

    def trial(self):
        if self.client not in self.trials:
            if len(self.trials) >= 6:
                del self.trials[next(iter(self.trials))]
            self.trials[self.client] = Trial()
        return self.trials[self.client]

    def clear(self):
        self.version += 1
        self.reading, self.rect, self.source = {}, None, ""
        self.status = "waiting" if self.turn else "off"

    def stop(self):
        with self.lock:
            self.turn = ""
            self.rect = self.hwnd = None
            if self.process and self.process.poll() is None:
                self.process.terminate()
            self.process = None
            self.status = "off"

    def start(self, port):
        if self.turn:
            return
        if not EXE.is_file():
            raise FileNotFoundError
        from . import sekhemas_read, sekhemas_windows  # load vision only on demand
        token = secrets.token_hex(12)
        env = {k: v for k, v in os.environ.items() if k != "ELECTRON_RUN_AS_NODE"}
        self.process = subprocess.Popen([str(EXE), str(HERE/"sekhemas-overlay.cjs"),
                                       f"--home=http://127.0.0.1:{port}", "--turn="+token],
                                       env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                       stderr=subprocess.DEVNULL)
        self.turn = token
        self.clear()
        self.worker = threading.Thread(target=self._watch, args=(token,), daemon=True, name="Sekhemas")
        self.worker.start()

    def action(self, request, port):
        with self.lock:
            op = request["op"]
            if op == "stop":
                self.stop()
            elif op in ("clear", "reset"):
                if op == "reset":
                    self.state = settings(request["state"])
                    self.trials[self.client] = Trial()
                self.clear()
            elif op == "relic":
                if request.get("trialId") != self.trial().id:
                    raise ValueError
                self.trial().put(request, manual=True)
                self.version += 1
            elif op == "forget":
                if request.get("trialId") != self.trial().id:
                    raise ValueError
                self.trial().remove(request["x"], request["y"])
                self.version += 1
            elif op == "clearEffects":
                self.trial().effects = dict(boons=[], afflictions=[], relicEffects=[])
                self.version += 1
            elif op in ("config", "start"):
                config = settings(request["state"])
                if config["floor"] != self.state["floor"] and self.reading.get("kind") == "rooms":
                    self.clear()
                self.state = config
                if op == "start":
                    self.start(port)
            elif op == "manual" and not self.turn:
                self.reading = manual(request)
                self.source, self.status = "manual", "off"
                self.version += 1
            else:
                raise ValueError

    def upload(self, body):
        from .sekhemas_read import inspect
        from .sekhemas_windows import ocr
        with self.lock:
            if self.turn:
                return "active"
            version = self.version
        reading = inspect(decode(body), ocr)
        with self.lock:
            if self.turn or version != self.version:
                return "changed"
            if not reading:
                return "unknown"
            self.client = None
            self.trial().observe(reading)
            self.reading = accumulate(self.reading if self.source == "image" else {}, reading)
            self.source, self.status = "image", "off"
            self.version += 1
        return ""

    def _watch(self, token):
        import cv2
        from .sekhemas_read import inspect
        from .sekhemas_shop import shop_signature
        from .sekhemas_altar import altar_signature
        from .sekhemas_windows import foreground, capture, ocr
        previous = last_game = None
        seen, checked, revision = 0, 0, -1
        while token == self.turn:
            time.sleep(.32)
            with self.lock:
                if token != self.turn:
                    return
                if self.process.poll() is not None:
                    self.stop()
                    self.status = "overlay"
                    return
                version = self.version
            try:
                game = foreground()
                if not game:
                    with self.lock:
                        if token == self.turn:
                            self.rect, self.status = None, "focus"
                    previous = None
                    continue
                hwnd, rect, cursor = game
                frame = capture(hwnd)
                thumb = shop_signature(frame)
                shop = thumb is not None
                if not shop and self.reading.get("kind") == "altar":
                    thumb = altar_signature(frame)
                if thumb is None:
                    thumb = cv2.cvtColor(cv2.resize(frame, (240, 150), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
                now = time.monotonic()
                same = last_game == (hwnd, rect) and revision == version
                unchanged = False
                if same and previous is not None and previous.shape == thumb.shape:
                    delta = cv2.absdiff(thumb, previous)
                    unchanged = (delta > 18).sum() < (15 if shop else 8)
                    if unchanged and now-checked < 4:
                        if self.rect:
                            seen = now
                        continue
                # Never keep a previous purchase visible while a changed shop is being processed.
                with self.lock:
                    if token != self.turn:
                        return
                    if self.reading.get("kind") == "shop" and not unchanged:
                        self.rect = None
                reading = inspect(frame, ocr, cursor)
                if foreground_pair(foreground()) != (hwnd, rect):
                    previous = None
                    continue
                with self.lock:
                    if self.turn != token or self.version != version:
                        continue
                    self.hwnd = hwnd
                    if self.client != hwnd:
                        self.client = hwnd
                        self.reading, self.source = {}, ""
                    if not reading:
                        self.rect, self.status = None, "waiting"
                    else:
                        last = self.reading if same and now-seen < 3 else {}
                        self.trial().observe(reading)
                        self.reading = accumulate(last, reading)
                        self.source, self.status, self.rect = "game", "reading", rect
                        seen = time.monotonic()
                previous, last_game, checked, revision = thumb, (hwnd, rect), time.monotonic(), version
            except Exception:
                with self.lock:
                    if token == self.turn:
                        self.rect, self.status = None, "capture"
                previous = None
                time.sleep(.9)


def foreground_pair(game):
    return game[:2] if game else None


guide = Guide()
atexit.register(guide.stop)


def handle(handler):
    if not handler.own_page():
        return handler.send_error(403)
    if handler.command == "GET":
        if handler.path == BASE+"/live":
            return handler.answer(guide.snapshot(live=True))
        if handler.path == BASE+"/catalog":
            return handler.answer(dict(ok=True, **CATALOG))
        return handler.answer(guide.snapshot())
    if handler.headers.get("X-Hideout") != "farm":
        return handler.send_error(403)
    image = handler.path == BASE+"/read"
    try:
        size = int(handler.headers.get("Content-Length", "0"))
        if not 0 < size <= (12 * 1024**2 if image else 32768):
            return handler.send_error(413)
        body = handler.rfile.read(size)
        if image:
            error = guide.upload(body)
            if error:
                return handler.answer(dict(ok=False, error=error))
        else:
            guide.action(json.loads(body), handler.server.server_address[1])
        result = guide.snapshot()
    except (ValueError, TypeError, KeyError):
        result = dict(ok=False, error="invalid")
    except FileNotFoundError:
        result = dict(ok=False, error="overlay")
    except (ImportError, RuntimeError, OSError, TimeoutError):
        result = dict(ok=False, error="capture")
    return handler.answer(result)
