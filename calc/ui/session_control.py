"""Controles locais do Hideout. Só comandos conhecidos, sem URLs ou argumentos da página."""
import ctypes
import http.client
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import threading
import time

HOME = Path(__file__).resolve().parents[2]
TOOLS = Path(os.environ.get("HIDEOUT_TRADE_DIR", r"C:\AutoClick POE")) / "overlay-python"
OFFICE = TOOLS / "poe2_prices_window.py"
MARKER = TOOLS / "overlay.py"
EVENT = "Local\\poe-trade-companion-poe2-hideout-"
lock = threading.Lock()
children = {}
MARKER_ACTIONS = {
    **{name: {"command": name} for name in (
        "show-now", "hide", "test-marker", "calibrate", "toggle-lock", "phone-on", "phone-off"
    )},
    "phone-pause": {"command": "phone-pause", "minutes": 30},
    "follow": {"command": "set-config", "changes": {"follow": True}},
    "fixed": {"command": "set-config", "changes": {"follow": False}},
}
OFFICE_ACTIONS = {
    "listen-on": ("listening", True), "listen-off": ("listening", False),
    "craft-on": ("craft", True), "craft-off": ("craft", False),
    "show": ("visible", True), "hide": ("visible", False), "stop": ("ready", False),
}


def event(name, send=False):
    if os.name != "nt":
        return False
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenEventW.argtypes = [ctypes.c_uint32, ctypes.c_int, ctypes.c_wchar_p]
    kernel.OpenEventW.restype = ctypes.c_void_p
    kernel.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
    kernel.SetEvent.argtypes = kernel.CloseHandle.argtypes = [ctypes.c_void_p]
    handle = kernel.OpenEventW(2 if send else 0x100000, False, EVENT + name)
    if not handle:
        return False
    try:
        return bool(kernel.SetEvent(handle)) if send else kernel.WaitForSingleObject(handle, 0) == 0
    finally:
        kernel.CloseHandle(handle)


def busy(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=.12):
            return True
    except OSError:
        return False


def local(port, path, data=None):
    # Loopback direto, sem proxy nem redirecionamento HTTP. Nunca consultar o Trade aqui.
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=.65)
    try:
        if data is None:
            conn.request("GET", path)
        else:
            conn.request("POST", path, json.dumps(data), {"Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status == 200:
            body = json.loads(response.read(65536))
            if isinstance(body, dict):
                return body
    except (OSError, http.client.HTTPException, ValueError):
        pass
    finally:
        conn.close()
    return {}


def finder():
    for port in range(8777, 8787):
        if busy(port):
            info = local(port, "/api/status")
            if info.get("app_version") and info.get("game") == "poe2":
                return port
    return None


def office_supported():
    # Uma versão anterior ignora --hideout e ligaria escuta e sincronização.
    return (OFFICE.is_file() and OFFICE.with_name("poe2_hideout.py").is_file()
            and b'"--hideout"' in OFFICE.read_bytes())


def office():
    info = {name: event(name) for name in ("ready", "listening", "craft", "visible", "owned")}
    info["online"] = busy(8799)
    info["ready"] = info["ready"] and info["online"]
    info["installed"] = OFFICE.is_file()
    return info


def marker():
    info = local(47800, "/health")
    ready = bool(info.get("ok") and info.get("version") and info.get("uiReady"))
    config = local(47800, "/config").get("config") if ready else None
    phone = info.get("phone")
    return {"ready": ready, "installed": MARKER.is_file(), "locked": bool(info.get("locked")),
            "protected": bool(info.get("requiresToken")),
            "follow": config.get("follow") if isinstance(config, dict) else None,
            "phone": ({k: phone.get(k) for k in ("ligado", "pausa", "configurado")}
                      if isinstance(phone, dict) else None)}


def status():
    return {"ok": True, "office": office(), "marker": marker(), "finder": finder(),
            "campaign": busy(8794), "campaignAvailable": Path(__file__).with_name("overlay_start.py").is_file()}


def start(name, script, *args):
    child = children.get(name)
    if child and child.poll() is None:
        return
    if not script.is_file():
        raise FileNotFoundError(script.name)
    children[name] = subprocess.Popen(
        [sys.executable, "-B", "-X", "utf8", str(script), *args], cwd=script.parent,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def wait_for(ready, seconds=5):
    deadline = time.monotonic() + seconds
    while not ready():
        if time.monotonic() >= deadline:
            return False
        time.sleep(.12)
    return True


def manage(action):
    if action == "state":
        return status()
    if not lock.acquire(blocking=False):
        return {"ok": False, "error": "pending"}
    try:
        opened_office = False
        if action in ("start", "office-start", "marker-start"):
            if action != "marker-start" and not busy(8799):
                if not office_supported():
                    return {"ok": False, "error": "upgrade"}
                start("office", OFFICE, "--hideout")
                opened_office = True
            if action != "office-start" and not busy(47800):
                start("marker", MARKER)
            if not wait_for(lambda: (not opened_office or (busy(8799) and event("ready")))
                            and (action == "office-start" or marker()["ready"]), 8):
                return {"ok": False, "error": "unavailable"}
        elif action == "finder-start":
            if not finder():
                start("finder", HOME / "app.py", "--no-browser")
                if not wait_for(finder, 12):
                    return {"ok": False, "error": "unavailable"}
        elif action.startswith("office-") and action[7:] in OFFICE_ACTIONS:
            name = action[7:]
            key, value = OFFICE_ACTIONS[name]
            if not event("ready") or (name == "stop" and not event("owned")):
                return {"ok": False, "error": "legacy"}
            if not event(name, True) or not wait_for(lambda: event(key) == value, 2):
                return {"ok": False, "error": "unavailable"}
        elif action.startswith("marker-") and action[7:] in MARKER_ACTIONS:
            if not marker()["ready"] or not local(47800, "/control", MARKER_ACTIONS[action[7:]]).get("ok"):
                return {"ok": False, "error": "unavailable"}
            time.sleep(.18)  # O marcador aplica comandos na próxima atualização do Tk.
        else:
            return {"ok": False, "error": "unknown"}
        return {"ok": True, "openedOffice": opened_office}
    except OSError:
        return {"ok": False, "error": "launch"}
    finally:
        lock.release()


def handle(handler):
    # O header de ação exige preflight em páginas de outra origem. Não aceitamos CORS.
    port = handler.server.server_address[1]
    host = handler.headers.get("Host")
    if (port != 8790 or not handler.own_page() or handler.headers.get("Origin") != f"http://{host}"
            or handler.headers.get("X-Hideout") != "central" or handler.headers.get("Content-Length", "0") != "0"):
        return handler.send_error(403)
    action = handler.path[len("/local/central/"):]
    if action == "shutdown" and getattr(handler.server, "silent_launcher", False):
        handler.answer({"ok": True})
        threading.Thread(target=handler.server.shutdown, daemon=True).start()
        return
    result = manage(action)
    if action == "state":
        result["silent"] = bool(getattr(handler.server, "silent_launcher", False))
    return handler.answer(result)
