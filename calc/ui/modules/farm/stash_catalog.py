"""Catálogo local e opcional de Ctrl+C e tooltips do PoE 2. Sem teclas ou consultas ao Trade."""
import atexit
from collections import deque
import ctypes
from ctypes import wintypes as W
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import threading
import time
from urllib.parse import parse_qs, urlsplit

HERE = Path(__file__).resolve().parent
EXE = HERE.parents[3] / "overlay/node_modules/electron/dist/electron.exe"
OVERLAY = HERE / "stash-catalog-overlay.cjs"
BASE = "/local/farm/stash-catalog"
IDLE = 15 * 60
MAX_TEXT = 16384
HEADER = re.compile(
    r"(?:Item Class: [^\n]{1,100}\n)?"
    r"Rarity: (?:Normal|Magic|Rare|Unique|Currency)\n"
    r"(?:[^\n]{1,200}\n){1,2}-{6,}\n\S"
)


def _item(text):
    text = text.strip().replace("\r\n", "\n")
    if len(text) <= MAX_TEXT and HEADER.match(text) and text.count("Rarity: ") == 1:
        return text


def _position(game):
    hwnd, rect, cursor = game or (None, None, None)
    mouse = [round(cursor[0] * rect[2]), round(cursor[1] * rect[3])] if cursor is not None else None
    return hwnd, rect, mouse


class _Clipboard:
    def __init__(self):
        if os.name != "nt":
            raise OSError
        # A mesma validação por título + executável do guia. Não inicia OCR.
        from .sekhemas_windows import foreground
        self.foreground = foreground
        self.user = u = ctypes.WinDLL("user32")
        self.kernel = k = ctypes.WinDLL("kernel32")
        for fn, args, result in (
            (u.GetClipboardSequenceNumber, [], W.DWORD),
            (u.GetClipboardOwner, [], W.HWND),
            (u.GetWindowThreadProcessId, [W.HWND, ctypes.POINTER(W.DWORD)], W.DWORD),
            (u.GetForegroundWindow, [], W.HWND),
            (u.OpenClipboard, [W.HWND], W.BOOL),
            (u.GetClipboardData, [W.UINT], W.HANDLE),
            (u.CloseClipboard, [], W.BOOL),
            (k.GlobalSize, [W.HANDLE], ctypes.c_size_t),
            (k.GlobalLock, [W.HANDLE], ctypes.c_void_p),
            (k.GlobalUnlock, [W.HANDLE], W.BOOL),
        ):
            fn.argtypes, fn.restype = args, result
        self.sequence = u.GetClipboardSequenceNumber()
        self.window = None

    def _pid(self, hwnd):
        pid = W.DWORD()
        if self.user.GetWindowThreadProcessId(hwnd, ctypes.byref(pid)):
            return pid.value

    def _read(self, hwnd, sequence):
        u, k = self.user, self.kernel
        if u.GetForegroundWindow() != hwnd or u.GetClipboardSequenceNumber() != sequence:
            return
        owner = u.GetClipboardOwner()
        if owner != hwnd:
            pid = self._pid(hwnd)
            if not owner or not pid or self._pid(owner) != pid:
                return
        handle = u.GetClipboardData(13)  # CF_UNICODETEXT
        size = k.GlobalSize(handle) if handle else 0
        if not 2 <= size <= (MAX_TEXT + 1) * 2:
            return
        ptr = k.GlobalLock(handle)
        if ptr:
            try:
                raw = ctypes.string_at(ptr, size)
                text = raw.decode("utf-16-le", errors="replace").partition("\0")[0]
            finally:
                k.GlobalUnlock(handle)
            if u.GetForegroundWindow() == hwnd:
                return text

    def sample(self):
        """Mudar o foco ou voltar ao jogo só atualiza a referência, nunca lê a cópia antiga."""
        hwnd, rect, cursor = _position(self.foreground())
        sequence = self.user.GetClipboardSequenceNumber()
        previous, self.window = self.window, hwnd
        text = None
        if hwnd and hwnd == previous and cursor is not None and sequence and sequence != self.sequence:
            if not self.user.OpenClipboard(None):
                return rect, cursor, None  # Outra aplicação está lendo. Tente na próxima amostra.
            try:
                text = self._read(hwnd, sequence)
            finally:
                self.user.CloseClipboard()
        self.sequence = sequence
        return rect, cursor, text


def _launch(port):
    if not EXE.is_file() or not OVERLAY.is_file():
        raise FileNotFoundError
    env = {k: v for k, v in os.environ.items() if k != "ELECTRON_RUN_AS_NODE"}
    return subprocess.Popen([str(EXE), str(OVERLAY), f"--home=http://127.0.0.1:{port}"],
                            env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL)


def _hover_reader():
    from .stash_catalog_ocr import HoverReader
    return HoverReader()


def _resume(request):
    """Valida a sessão anterior antes de reabrir o leitor após uma atualização."""
    session = request.get("session")
    items = request.get("items")
    if (not isinstance(session, str) or not re.fullmatch("[a-f0-9]{24}", session) or
            not isinstance(items, list) or not 1 <= len(items) <= 576 or type(request.get("hover")) is not bool):
        raise ValueError
    previous = 0
    for event in items:
        if (not isinstance(event, dict) or set(event) != {"id", "text", "source", "x", "y"} or
                event["source"] not in ("copy", "ocr") or not isinstance(event["text"], str) or
                not _item(event["text"]) or type(event["id"]) is not int or not previous < event["id"] < 2**31 or
                any(v is not None and (type(v) is not int or not 0 <= v < 65536) for v in (event["x"], event["y"]))):
            raise ValueError
        previous = event["id"]
    slots = request.get("slots", [])
    floor = request.get("floor", 0)
    markers = request.get("markers", True)
    mark_after = request.get("markAfter", 0)
    if (not isinstance(slots, list) or len(slots) > len(items) or type(markers) is not bool or
            any(type(v) is not int or not 0 <= v <= previous for v in (floor, mark_after))):
        raise ValueError
    located = {e["id"] for e in items if e["x"] is not None and e["y"] is not None}
    last_id = last_floor = last_n = 0
    for slot in slots:
        if not isinstance(slot, list) or len(slot) != 7 or any(type(v) is not int for v in slot):
            raise ValueError
        i, start, n, x, y, w, h = slot
        if (i not in located or i <= last_id or not last_floor <= start <= floor or start >= i or
                (start < floor < i) or (last_floor < start < last_id) or
                (start == last_floor and last_n and n != last_n) or
                n not in (12, 24) or not 0 <= x < x + w <= n or not 0 <= y < y + h <= n):
            raise ValueError
        last_id, last_floor, last_n = i, start, n
    return session, items, slots, floor, markers, mark_after


class Catalog:
    def __init__(self):
        self.lock = threading.Lock()
        self.process = self.rect = self.error = None
        self.hover = self.ocr_error = False
        self.ocr_worker = None
        self.session = ""
        self.seq = 0
        self.items = deque(maxlen=576)  # uma aba quad
        self.board = None
        self.slots = {}
        self.floor = 0
        self.markers = True
        self.mark_after = 0

    def _stop(self, error=None):
        process, self.process = self.process, None
        self.rect, self.error = None, error
        self.hover = False
        if process and process.poll() is None:
            try:
                process.terminate()
            except OSError:
                self.error = "overlay"

    def stop(self):
        with self.lock:
            self._stop()

    def shutdown(self):
        self.stop()
        if self.ocr_worker and self.ocr_worker.is_alive():
            self.ocr_worker.join(timeout=2)

    def start(self, port, hover=True, resume=None):
        with self.lock:
            if resume and self.session:
                raise ValueError
            if self.process and self.process.poll() is None:
                return
            self._stop()
            try:
                reader = _Clipboard()
            except (OSError, ImportError, AttributeError):
                self.error = "capture"
                return
            try:
                self.process = _launch(port)
                worker = threading.Thread(target=self._watch, args=(self.process, reader),
                                          daemon=True, name="StashCatalog")
                worker.start()
            except (RuntimeError, OSError):
                self._stop("overlay")
                return
            self.session = secrets.token_hex(12)
            self.error = None
            self.last = time.monotonic()
            self.seq = 0
            self.items.clear()
            self.board = None
            self.slots.clear()
            self.floor = 0
            self.mark_after = 0
            if resume:
                self.session, items, slots, self.floor, self.markers, self.mark_after = resume
                self.items.extend(items)
                self.slots.update((s[0], s) for s in slots)
                self.seq = items[-1]["id"]
            self.hover, self.ocr_error = hover, False
            if hover:
                self.ocr_worker = threading.Thread(target=self._watch_hover, args=(self.process, reader.foreground, self.seq),
                                                   daemon=True, name="StashTooltip")
                try:
                    self.ocr_worker.start()
                except RuntimeError:
                    self.hover, self.ocr_error = False, True

    def _record(self, text, source, mouse):
        if text and (item := _item(text)):
            self.last = time.monotonic()
            x, y = mouse or (None, None)
            # Moving inside the last confirmed outline can trigger a new OCR
            # pass. Keep the history space for other items and real changes.
            slot = self.slots.get(self.seq)
            if (slot and self.seq > self.mark_after and mouse and self.board and self.board[2]
                    and self.rect == self.board[1] and self.last - self.board[0] < 2.2
                    and self.items[-1]["text"] == item and self.items[-1]["source"] == source):
                _, start, n, col, row, w, h = slot
                x0, y0, dx, dy, side = self.board[2]["grid"]
                if (start == self.floor and side == n and
                        x0 + col*dx <= x < x0 + (col+w)*dx and y0 + row*dy <= y < y0 + (row+h)*dy):
                    return
            self.seq += 1
            if len(self.items) == self.items.maxlen:
                self.slots.pop(self.items[0]["id"], None)
            self.items.append(dict(id=self.seq, text=item, source=source, x=x, y=y))

    def _watch(self, process, reader):
        while True:
            with self.lock:
                if process is not self.process:
                    return
                exit_code = process.poll()
                if exit_code is not None:
                    self._stop("overlay" if exit_code else None)
                    return
                if time.monotonic() - self.last >= IDLE:
                    self._stop("idle")
                    return
                try:
                    self.rect, mouse, text = reader.sample()
                    self._record(text, "copy", mouse)
                except (OSError, RuntimeError, ValueError, ctypes.ArgumentError):
                    self._stop("capture")
                    return
            time.sleep(.07)

    def _remember_board(self, rect, state):
        # A marcação visual expira ao sair do jogo, mas o catálogo ainda
        # precisa reconhecer as releituras ao voltar ou abrir outra aba.
        self.board = (time.monotonic(), rect, state)
        if not state:
            return
        self.floor = state["floor"]
        n = state["grid"][4]
        for i, col, row, w, h in state["marks"]:
            if self.items and i >= self.items[0]["id"] and i not in self.slots:
                self.slots[i] = [i, self.floor, n, col, row, w, h]

    def _watch_hover(self, process, foreground, restored_through=0):
        # OCR pode demorar mais que o intervalo entre duas cópias do jogador.
        reader = None
        try:
            reader = _hover_reader()
            try:
                from .stash_catalog_marks import Board
                board = Board()
                restored_size = None
                with self.lock:
                    board.floor = board.last = self.floor
                    for i, start, n, *area in self.slots.values():
                        if start == board.floor:
                            restored_size = n
                            board.marks[i] = [i, *area]
                            board.last = max(board.last, i)
            except ImportError:
                board = None
            while True:
                time.sleep(.075)
                with self.lock:
                    if process is not self.process:
                        return
                    reader.track_board = board is not None
                hwnd, rect, mouse = _position(foreground())
                text = reader.poll(rect, mouse)  # Sem foco, limpa a posição anterior.
                if text and hwnd and mouse and _position(foreground())[:2] == (hwnd, rect):
                    with self.lock:
                        if self.process is process and process.poll() is None:
                            self._record(text, "ocr", mouse)
                frame, reader.frame = reader.frame, None
                if board is not None and reader.track_board and frame is not None and hwnd:
                    with self.lock:
                        items = [e for e in self.items if e["id"] > board.floor]
                    try:
                        board.observe(frame, items)
                        if restored_size and board.grid:
                            # Outra aba aberta durante a atualização. Só as leituras
                            # feitas depois da retomada pertencem à nova grade.
                            if board.grid[4] != restored_size:
                                board.floor = max(board.floor, restored_through)
                                board.marks = {i: m for i, m in board.marks.items() if i > board.floor}
                            restored_size = None
                        state = board.snapshot()
                    except Exception:
                        # An unavailable grid must not disable tooltip or clipboard reading.
                        state = None
                    finally:
                        del frame
                    with self.lock:
                        if process is self.process:
                            self._remember_board(rect, state)
        except Exception:
            # Até uma falha nativa do OpenCV deve desligar só a leitura visual.
            with self.lock:
                if process is self.process:
                    self.hover, self.ocr_error = False, True
        finally:
            if reader:
                reader.close()

    def snapshot(self, after=0, session=None, located=0):
        with self.lock:
            if session is not None and session != self.session:
                after = 0
            if session != self.session:
                located = 0
            page, size = [], 0
            for event in self.items:
                if event["id"] > after:
                    size += len(json.dumps(event))
                    if page and (len(page) >= 64 or size > 96 * 1024):
                        break
                    page.append(event)
            visible = (self.markers and self.rect and self.board and self.rect == self.board[1]
                       and time.monotonic() - self.board[0] < 2.2)
            return dict(active=self.process is not None, open=self.rect is not None, rect=self.rect,
                        markers=self.markers, markAfter=self.mark_after, board=self.board[2] if visible else None,
                        floor=self.floor, slots=[self.slots[i] for i in sorted(self.slots) if i > located],
                        seq=self.seq, session=self.session, items=page, error=self.error,
                        hover=self.hover, ocrError=self.ocr_error,
                        more=bool(page and page[-1]["id"] < self.seq))


catalog = Catalog()
atexit.register(catalog.shutdown)


def handle(handler):
    url = urlsplit(handler.path)
    if url.path != BASE:
        return handler.send_error(404)
    origin = handler.headers.get("Origin")
    home = "http://" + handler.headers.get("Host", "")
    if not handler.own_page() or (origin is not None and origin != home):
        return handler.send_error(403)
    if handler.command == "GET":
        try:
            query = parse_qs(url.query, keep_blank_values=True, max_num_fields=8)
            after = int(query.get("after", ["0"])[0])
            located = int(query.get("located", ["0"])[0])
            if after < 0 or located < 0:
                raise ValueError
        except ValueError:
            return handler.send_error(400)
        session = query.get("session", [None])[0]
        return handler.answer(catalog.snapshot(after, session, located) if located else catalog.snapshot(after, session))
    if handler.command != "POST":
        return handler.send_error(405)
    if origin != home or handler.headers.get("X-Hideout") != "farm":
        return handler.send_error(403)
    try:
        size = int(handler.headers.get("Content-Length", "0"))
        restoring = handler.headers.get("X-Stash-Resume") == "1"
        if not 0 < size <= (12 * 1024 * 1024 if restoring else 1024):
            return handler.send_error(413)
        request = json.loads(handler.rfile.read(size))
        if restoring:
            if not isinstance(request, dict) or request.get("op") != "resume":
                raise ValueError
            replay = _resume(request)
            catalog.start(handler.server.server_address[1], request["hover"], replay)
            return handler.answer(catalog.snapshot())
        if request in ({"op": "clearMarks"}, {"op": "showMarks"}, {"op": "hideMarks"}):
            with catalog.lock:
                if request["op"] == "clearMarks":
                    catalog.mark_after = catalog.seq
                else:
                    catalog.markers = request["op"] == "showMarks"
            return handler.answer(catalog.snapshot())
        if request != {"op": "stop"} and not (
                isinstance(request, dict) and request.get("op") == "start" and
                set(request) <= {"op", "hover"} and type(request.get("hover", True)) is bool):
            return handler.send_error(400)
    except (ValueError, RecursionError):
        return handler.send_error(400)
    if request["op"] == "start":
        catalog.start(handler.server.server_address[1], request.get("hover", True))
    else:
        catalog.stop()
    return handler.answer(catalog.snapshot())
