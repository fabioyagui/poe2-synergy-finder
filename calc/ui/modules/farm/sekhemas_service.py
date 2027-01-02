"""Manual carry checklist and receipts. Only new area notifications are observed."""

import json
import math
import re
import sqlite3
import threading
import time
import unicodedata
from contextlib import closing
from pathlib import Path
from uuid import uuid4

FILE = Path(__file__).resolve().parents[4] / "data/hideout/sekhemas-service.db"
_SCHEMA = """CREATE TABLE IF NOT EXISTS history (
    id INTEGER PRIMARY KEY, service TEXT NOT NULL, at INTEGER NOT NULL,
    action TEXT NOT NULL, state TEXT NOT NULL)"""
_CURRENCIES = ("divine", "chaos", "exalted")
_STEPS = {
    "pt": (
        ("Confirme a Barya e o acordo",
         "Método da comunidade, sem confirmação neste patch. Confira no jogo os 4 andares da Barya e a elegibilidade de todos. Combine valor, moeda e momento do pagamento. Não há garantia."),
        ("Pare antes de Zarokh",
         "Chegue à sala do mapa do 4º andar. Aguarde ali sem entrar na arena de Zarokh."),
        ("Reúna o grupo no altar",
         "Se necessário, salve a prova e saia pelo portal. Convide os clientes no jogo e reúna o grupo no altar."),
        ("Confira a entrada e a Honra",
         "Entrem juntos. Confira se todos carregaram a área e verifique a Honra. Se o jogo bloquear a entrada tardia, pare aqui."),
        ("Enfrente Zarokh",
         "Os clientes aguardam na sala do mapa. Só o anfitrião enfrenta o chefe. Evite golpes, pois a perda de Honra pode afetar o grupo."),
        ("Confira a recompensa",
         "Espere as armadilhas pararem. Leve o grupo ao altar e confira se cada cliente conseguiu resgatar a recompensa."),
        ("Confira os pagamentos e encerre",
         "Verifique no jogo o valor e a moeda recebidos de cada cliente. Marque cada pagamento manualmente e encerre o serviço."),
    ),
    "en": (
        ("Check the Barya and terms",
         "Community method, unverified on this patch. Check the four-floor Barya and everyone’s eligibility in game. Agree on price, currency and payment timing. Success is not guaranteed."),
        ("Stop before Zarokh",
         "Wait in the map room on floor 4 before entering Zarokh’s arena."),
        ("Gather at the altar",
         "If necessary, save the trial and leave through the portal. Invite clients in game and meet at the altar."),
        ("Check entry and Honour",
         "Enter together. Confirm everyone has loaded in and check Honour. Stop here if the game prevents late entry."),
        ("Fight Zarokh",
         "Clients wait in the map room. Only the host fights the boss. Avoid hits because Honour loss can affect the group."),
        ("Check rewards",
         "Wait for traps to stop. Bring everyone to the altar and check that each client claimed the reward."),
        ("Verify payments and close",
         "Verify the amount and currency received from each client in game. Mark each payment manually and end the service."),
    ),
}

# The optional log prefix contains a timestamp and numeric/hex counters.
_AREA = re.compile(rb"(?:[0-9/:. A-Fa-f-]+)?\[INFO Client ([0-9]+)\] : ([^:\r\n]{1,128}) has (joined|left) the area\.\r?\n")


def _name(raw):
    if not isinstance(raw, str):
        raise ValueError
    name = unicodedata.normalize("NFC", raw.strip())
    if not re.fullmatch(r"[\w'-]{1,32}", name):
        raise ValueError
    return name


def _amount(n):
    if type(n) not in (int, float) or not 0 <= n <= 2**53-1 or not math.isfinite(n):
        raise ValueError
    return n


def _target(hwnd):
    from ctypes import byref, wintypes
    from . import temple_shot
    program = temple_shot.program(hwnd)
    pid = wintypes.DWORD()
    temple_shot.user.GetWindowThreadProcessId(hwnd, byref(pid))
    if program and pid.value:
        return Path(program).parent / "logs/Client.txt", pid.value
    return None


class _Arrivals:
    """One bound window, ephemeral names. Never read from before the initial EOF."""

    def __init__(self):
        self.client = self.target = self.cursor = None
        self.skip = False
        self.here = {}

    def poll(self, client, players=()):
        if type(client) is not int or client <= 0 or self.client not in (None, client):
            return
        self.client = client
        try:
            if not self.target:
                self.target = _target(client)
            if not self.target:
                return
            path, pid = self.target
            stat = path.stat()
            if not self.cursor or self.cursor[0] != stat.st_ino or self.cursor[1] > stat.st_size:
                self.here.clear()
                self.skip = False
                self.cursor = stat.st_ino, stat.st_size
                return
            offset = self.cursor[1]
            if offset == stat.st_size:
                return
            confirmed = {p["name"].casefold() for p in players}
            with path.open("rb") as log:
                log.seek(offset)
                while log.tell() < min(stat.st_size, offset + 262144):
                    line = log.readline(4096)
                    if not line.endswith(b"\n"):
                        # Skip the rest of an oversized line, including any
                        # notification-shaped suffix. Otherwise wait for a newline.
                        if len(line) == 4096:
                            self.skip = True
                            self.cursor = stat.st_ino, log.tell()
                            continue
                        break
                    self.cursor = stat.st_ino, log.tell()
                    if self.skip:
                        self.skip = False
                        continue
                    message = _AREA.fullmatch(line)
                    if not message or int(message[1]) != pid:
                        continue
                    try:
                        name = _name(message[2].decode("utf-8"))
                    except ValueError:
                        continue
                    key = name.casefold()
                    self.here.pop(key, None)
                    if message[3] == b"joined":
                        self.here[key] = name
                        suggestions = [k for k in self.here if k not in confirmed]
                        if len(suggestions) > 12:
                            del self.here[suggestions[0]]
        except (OSError, ImportError, AttributeError):
            # A missing game log must never interrupt the manual checklist.
            self.cursor = None
            self.here.clear()


class Service:
    def __init__(self, path=None):
        self.path = Path(path) if path is not None else FILE
        self._lock = threading.Lock()
        self._arrivals = _Arrivals()
        self._id = None
        self._state = dict(active=False, step=0, price=0, currency="divine", players=[])
        if self.path.is_file():
            with closing(sqlite3.connect(self.path, timeout=.5)) as db:
                db.execute(_SCHEMA)
                last = db.execute("SELECT service,state FROM history ORDER BY id DESC LIMIT 1").fetchone()
                if last:
                    self._id, self._state = last[0], json.loads(last[1])

    def _save(self, key, action, state):
        # One revision per explicit action. Watcher observations never enter history.
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path, timeout=.5)) as db, db:
            db.execute(_SCHEMA)
            db.execute("INSERT INTO history(service,at,action,state) VALUES (?,?,?,?)",
                       (key, int(time.time()), action, json.dumps(state, ensure_ascii=False)))
        self._id, self._state = key, state

    def snapshot(self, lang="pt"):
        with self._lock:
            lang = "en" if lang == "en" else "pt"
            here = self._arrivals.here
            players = [dict(p, here=p["name"].casefold() in here) for p in self._state["players"]]
            confirmed = {p["name"].casefold() for p in players}
            suggestions = [n for k, n in here.items() if k not in confirmed]
            steps = [dict(title=title, detail=detail) for title, detail in _STEPS[lang]]
            return dict(self._state, steps=steps, lang=lang, players=players, suggestions=suggestions)

    def watch(self, client):
        with self._lock:
            if self._state["active"]:
                self._arrivals.poll(client, self._state["players"])

    def action(self, request, client):
        with self._lock:
            action = request.get("action")
            key = self._id
            players = [p.copy() for p in self._state["players"]]
            state = dict(self._state, players=players)
            if action == "start":
                if state["active"]:
                    raise ValueError
                key = uuid4().hex
                state.update(active=True, step=0, players=[])
            elif not state["active"]:
                raise ValueError
            elif action == "end":
                state["active"] = False
            elif action == "step":
                step = request.get("step")
                if type(step) is not int or not 0 <= step < len(_STEPS["pt"]):
                    raise ValueError
                state["step"] = step
            elif action in ("add", "remove", "paid"):
                name = _name(request.get("name"))
                player = next((p for p in players if p["name"].casefold() == name.casefold()), None)
                if action == "add":
                    if player or len(players) >= 5:
                        raise ValueError
                    players.append(dict(name=name, amount=0, paid=False))
                elif not player:
                    raise ValueError
                elif action == "remove":
                    players.remove(player)
                else:
                    paid = request.get("paid")
                    if type(paid) is not bool:
                        raise ValueError
                    amount = _amount(request.get("amount", state["price"])) if paid else 0
                    player.update(paid=paid, amount=amount)
            elif action != "price":
                raise ValueError
            if action in ("start", "price"):
                currency = request.get("currency", state["currency"])
                if currency not in _CURRENCIES:
                    raise ValueError
                if currency != state["currency"] and any(p["paid"] for p in state["players"]):
                    # A currency edit cannot relabel receipts already confirmed.
                    raise ValueError
                state.update(price=_amount(request.get("price", state["price"])), currency=currency)
            self._save(key, action, state)
            if action in ("start", "end"):
                self._arrivals = _Arrivals()
                if action == "start":
                    self._arrivals.poll(client)
