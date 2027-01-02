"""Private, opt-in altar, trial, room and merchant guidance for the local Hideout."""
import atexit
import json
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess
import threading
import time

from .sekhemas_plan import AFFLICTIONS, BOONS, REWARDS, ROOMS, plan
from .sekhemas_run import Trial, effective
from .sekhemas_route import accumulate as remember_map, decision, remember_plan
from .sekhemas_diary import Diary
from .sekhemas_service import Service

HERE = Path(__file__).resolve().parent
EXE = HERE.parents[3] / "overlay/node_modules/electron/dist/electron.exe"
BASE = "/local/farm/sekhemas"
CATALOG = {key: sorted(table) for key, table in (
    ("rooms", ROOMS), ("rewards", REWARDS), ("afflictions", AFFLICTIONS), ("boons", BOONS))}
DEFAULTS = dict(goal="farm", floor=1, autoFloor=True, avoidGauntlet=True, overlayLang=None,
                honour=None, water=None, boons=[], afflictions=[], lang="pt")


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
    if (type(state["autoFloor"]) is not bool or type(state["avoidGauntlet"]) is not bool
            or state["overlayLang"] not in (None, "pt", "en")):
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
    return dict(kind="rooms", options=options, manual=True)


def accumulate(old, new, cursor=None):
    if new["kind"] == "rooms":
        return remember_map(old, new)
    if new["kind"] == "chests" or old.get("kind") == "chests" and new["kind"] == "hud":
        from .sekhemas_chests import remember_chests
        inventory = old if old.get("kind") == "chests" else {}
        if inventory and "spends" not in inventory:
            inventory = remember_chests({}, inventory)
        return remember_chests(inventory, new, cursor)
    if new.get("paused") and old.get("kind") in ("shop", "rooms"):
        if new["kind"] == "hud":
            new = dict(old, paused=True, hud={**old.get("hud", {}), **new.get("hud", {})})
            if old["kind"] == "rooms":
                new["cards"] = [[.34, .16, .32, .45]]
    if (old.get("kind") == new["kind"] == "shop" and not old.get("partial") and
            not new.get("partial") and new.get("water") is not None and old.get("water") == new["water"]):
        # Only stitch overlapping pages in the same unchanged shop. A purchase
        # invalidates even offscreen prices (Silver Tongue, free purchases).
        def key(row):
            return row["name"], row.get("price"), row.get("amount")
        visible = {key(r) for r in new["stock"]}
        if any(key(r) in visible for r in old["stock"]):
            extra = [dict(r, visible=False, pos=None) for r in old["stock"] if key(r) not in visible]
            return dict(new, stock=(new["stock"] + extra)[:24])
    return new


def evaluate(state, reading, run=None):
    if (run or {}).get("relicEffects"):
        state = {**state, "relicEffects": run["relicEffects"]}
    shop = reading.get("kind") == "shop"
    water = reading.get("water")
    if not shop:
        if state.get("water") is not None:
            water = state["water"]
        elif water is None and run:
            water = run["hud"].get("water")
    partial = (water is None or reading.get("partial", False)) if shop else any(
        row.get("affliction") == "?" for row in reading.get("options", ()))
    # The game may have just made everything free for one transaction.
    # Never assume all those zeroes will survive the first purchase.
    if shop and any(r.get("price") == 0 for r in reading.get("stock", ())):
        state = {**state, "boons": [*state.get("boons", []), "Balbala's Gift"]}
    # An unread price could change the whole basket. Do not spend a prior balance.
    result = plan({**state, "water": None if partial and shop else water},
                  reading.get("options", []), reading.get("stock", []))
    result.update(water=water, partial=partial, kind=reading.get("kind", ""), paused=bool(reading.get("paused")),
                  preview=reading.get("preview", []), nodes=reading.get("nodes", []), lang=state.get("lang", "pt"))
    if reading.get("kind") == "rooms":
        result.update(decision({**state, "water": water}, reading, result))
        result.update({k: reading.get(k) for k in ("cards", "column", "step", "center", "cursor", "pinned", "future", "origin", "edges")})
    if reading.get("kind") == "hud":
        result["previousPlan"] = reading.get("previousPlan", [])
    if reading.get("kind") == "pledge":
        from .sekhemas_pledge import advise
        result.update(advise({**state, "water": water}, reading))
    if reading.get("kind") == "chests":
        result.update(chest_view(reading, run, result["lang"]))
    return result


def chest_view(room, run, lang):
    from .sekhemas_chests import rank_chests
    counts = {**(run or {}).get("hud", {}), **room.get("hud", {})}
    return dict(chests=rank_chests(room["chests"], counts, lang),
                chestUncertain=sorted({key for key, _ in room.get("spends", [])}))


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


def _recheck_after(reading, shop):
    """Retry a missed OCR pass sooner on a still panel. Missing room
    choices that have not been hovered yet need no extra OCR."""
    kind = reading.get("kind")
    if reading.get("paused"):
        return 4
    if kind == "shop":
        return .75 if reading.get("partial") or reading.get("water") is None else 4
    if kind == "altar" and not reading.get("clearGrid") and not (reading.get("relic") or {}).get("mods"):
        return .75
    if shop:  # Price cups visible but the shop title was missed.
        return .75
    if kind == "rooms":
        missed = reading.get("cards") and not reading.get("options") and not reading.get("preview")
        if missed or reading.get("partial"):
            return .75
    return 4


class Guide:
    def __init__(self, diary=None, service=None):
        self.diary = diary
        self.service = service
        self.diary_error = False
        self.boards = {}
        self.resume_map = False
        self.resume_water = None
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
            if self.service:
                info["service"] = self.service.snapshot(self.state["overlayLang"] or self.state["lang"])
            if live and not visible:
                return info
            run = self.trial().snapshot()
            state = effective(self.state, run)
            if live and state["overlayLang"]:
                state["lang"] = state["overlayLang"]
            view = evaluate(state, self.reading, run)
            if not live and self.trial().chest_list:
                if view["kind"] == "chests":
                    if self.source == "game" and not visible:
                        view["chests"] = [dict(r, visible=False, pos=None, rect=None) for r in view["chests"]]
                    view["chestList"] = {key: view[key] for key in ("chests", "chestUncertain")}
                else:
                    view["chestList"] = chest_view(self.trial().chest_list, run, state["lang"])
            return {**info, "state": self.state, "run": run, "diaryError": self.diary_error, **view}

    def trial(self):
        if self.client not in self.trials:
            if len(self.trials) >= 6:
                del self.trials[next(iter(self.trials))]
            self.trials[self.client] = Trial()
        return self.trials[self.client]

    def clear(self):
        self.boards.clear()
        self.forget_chests()
        self.resume_map = False
        self.resume_water = None
        self.version += 1
        self.reading, self.rect, self.source = {}, None, ""
        self.status = "waiting" if self.turn else "off"

    def forget_chests(self):
        self.trial().chest_list = {}
        if self.reading.get("kind") == "chests":
            self.reading, self.rect = {}, None

    def observe(self, last, reading, cursor=None):
        """Keep a reward room per client, independently of OCR misses and menus."""
        trial = self.trial()
        kind = reading["kind"]
        floor = reading.get("hud", {}).get("floor")
        if kind in ("altar", "rooms") or (floor and trial.hud.get("floor") not in (None, floor)):
            trial.chest_list = {}
        trial.observe(reading)
        if kind == "chests" or trial.chest_list and kind == "hud":
            scene = dict(reading, hud=dict(trial.hud))
            trial.chest_list = accumulate(trial.chest_list, scene, cursor)
            return trial.chest_list
        if trial.chest_list:
            # A merchant or another popup invalidates only screen coordinates.
            trial.chest_list = accumulate(trial.chest_list, dict(kind="hud", hud=dict(trial.hud)))
        return accumulate({} if last.get("kind") == "chests" else last, reading)

    def record(self, reading, state, run, view):
        if self.diary:
            try:
                self.diary.record(self.client, reading, state, run, view)
                self.diary_error = False
            except (OSError, sqlite3.Error, ValueError, TypeError):
                self.diary_error = True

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
            if op == "service" and self.service:
                self.service.action(request, self.client)
            elif op == "stop":
                self.stop()
            elif op in ("clear", "reset"):
                if op == "reset":
                    self.state = settings(request["state"])
                    self.trials[self.client] = Trial()
                    if self.diary:
                        self.diary.new(self.client)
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
            elif op in ("chest", "clearChests"):
                trial = self.trial()
                if request.get("trialId") != trial.id or not trial.chest_list:
                    raise ValueError
                if op == "clearChests":
                    self.forget_chests()
                else:
                    from .sekhemas_chests import mark_chest
                    mark_chest(trial.chest_list, request["id"], request["used"])
                    if self.source == "game":
                        run = trial.snapshot()
                        state = effective(self.state, run)
                        self.record(trial.chest_list, state, run, chest_view(trial.chest_list, run, state["lang"]))
                self.version += 1
            elif op in ("config", "start"):
                config = settings(request["state"])
                resume = op == "start" and not self.turn and request.get("resumeMap") is True
                water = _number(request.get("resumeWater")) if resume else None
                if config["floor"] != self.state["floor"] and self.reading.get("kind") == "rooms":
                    self.clear()
                if config["floor"] != self.state["floor"]:
                    self.forget_chests()
                self.state = config
                if op == "start":
                    starting = not self.turn
                    self.start(port)
                    if starting:
                        self.resume_map, self.resume_water = resume, water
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
            self.reading = self.observe(self.reading if self.source == "image" else {}, reading)
            run = self.trial().snapshot()
            remember_plan(self.reading, evaluate(effective(self.state, run), self.reading, run))
            self.source, self.status = "image", "off"
            self.version += 1
        return ""

    def _watch(self, token):
        import cv2
        from .sekhemas_read import inspect
        from .sekhemas_shop import shop_signature
        from .sekhemas_chests import is_paused
        from .sekhemas_altar import altar_signature
        from .sekhemas_pledge_read import pledge_signature
        from .sekhemas_windows import foreground, capture, ocr
        previous = last_game = None
        seen, checked, revision, recheck = 0, 0, -1, 4
        while token == self.turn:
            # Poll the pixels of open decision panels more often. Combat,
            # pause menus and unfocused clients keep the normal cadence.
            fast = self.rect and self.reading.get("kind") in ("rooms", "shop") and not self.reading.get("paused")
            time.sleep(.15 if fast else .32)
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
                if self.service:
                    self.service.watch(hwnd)
                frame = capture(hwnd)
                thumb = shop_signature(frame)
                shop = thumb is not None
                if thumb is None and self.reading.get("kind") == "pledge":
                    thumb = pledge_signature(frame)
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
                    if unchanged and now-checked < recheck:
                        if self.rect:
                            seen = now
                        continue
                # Hide old advice before decoding another set of costs.
                with self.lock:
                    if token != self.turn:
                        return
                    if not unchanged and (self.reading.get("kind") == "shop" or
                                          self.reading.get("kind") == "pledge" and previous is not None):
                        self.rect = None
                reading = inspect(frame, ocr, cursor)
                if (same and self.reading.get("kind") in ("rooms", "shop", "chests")
                        and (not reading or reading["kind"] == "hud") and is_paused(frame, ocr)):
                    reading = dict(reading or {"kind": "hud"}, paused=True)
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
                    if (not reading and same and self.reading.get("kind") == "chests"
                            and now-seen < 2):
                        # Bridge short OCR gaps without leaving an old marker
                        # on the world or extending the timeout on a still image.
                        self.reading = self.observe({}, {"kind": "hud"})
                        thumb = None
                    elif not reading:
                        self.rect, self.status = None, "waiting"
                    else:
                        last = self.reading if same and (now-seen < 12 or self.reading.get("kind") == "rooms") else {}
                        kind = reading["kind"]
                        if kind == "pledge":
                            # Compare the same cells from the first pass. Retry a partial read.
                            thumb = None if reading.get("partial") else pledge_signature(frame)
                        floor = reading.get("hud", {}).get("floor", self.trial().hud.get("floor"))
                        if kind == "altar" or (self.trial().hud.get("floor") and floor != self.trial().hud.get("floor")):
                            self.boards.pop(hwnd, None)
                        if self.resume_map:
                            self.resume_map = False
                            water, self.resume_water = self.resume_water, None
                            if self.diary and kind == "hud":
                                try:
                                    restored = self.diary.resume_map(hwnd, reading.get("hud", {}), water)
                                    if restored:
                                        self.boards[hwnd] = restored
                                except (OSError, sqlite3.Error, ValueError):
                                    self.diary_error = True
                        if kind == "rooms":
                            last = self.boards.get(hwnd, {})
                            if floor:
                                reading.setdefault("hud", {})["floor"] = floor
                        if kind == "hud" and hwnd in self.boards:
                            board = self.boards[hwnd]
                            reading["previousPlan"] = board.get("lastPlan", board.get("previousPlan", []))
                        if kind == "rooms" and reading.get("column") is not None and not reading.get("cards"):
                            # A clean frame can still show a tooltip whose OCR failed.
                            hover = reading.get("cursor")
                            if hover and any(abs(hover[0]-x)*reading.get("aspect", 1.78) < .35*reading.get("step", .107)
                                             and abs(hover[1]-y) < .35*reading.get("step", .107)
                                             for x, y in reading.get("nodes", [])):
                                reading["cards"] = [[hover[0]-.135, hover[1]-.25, .27, .205]]
                        self.reading = self.observe(last, reading, cursor)
                        run = self.trial().snapshot()
                        state = effective(self.state, run)
                        view = evaluate(state, self.reading, run)
                        if kind == "rooms":
                            remember_plan(self.reading, view)
                            self.boards[hwnd] = self.reading
                        self.record(self.reading, state, run, view)
                        self.source, self.status, self.rect = "game", "reading", rect
                        seen = time.monotonic()
                recheck = _recheck_after(reading or {}, shop)
                previous, last_game, checked, revision = thumb, (hwnd, rect), time.monotonic(), version
            except Exception:
                with self.lock:
                    if token == self.turn:
                        self.rect, self.status = None, "capture"
                previous = None
                time.sleep(.9)


def foreground_pair(game):
    return game[:2] if game else None


guide = Guide(Diary(), Service())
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
            request = json.loads(body)
            if not isinstance(request, dict):
                raise ValueError
            if request.get("op") == "diary":
                with guide.lock:
                    if request.get("action") == "new":
                        guide.diary.new(guide.client)
                        guide.boards.clear()
                        guide.forget_chests()
                        guide.version += 1
                    return handler.answer(dict(ok=True, runs=guide.diary.list_runs()))
            guide.action(request, handler.server.server_address[1])
        result = guide.snapshot()
    except (ValueError, TypeError, KeyError):
        result = dict(ok=False, error="invalid")
    except FileNotFoundError:
        result = dict(ok=False, error="overlay")
    except (ImportError, RuntimeError, OSError, TimeoutError, sqlite3.Error):
        result = dict(ok=False, error="capture")
    return handler.answer(result)
