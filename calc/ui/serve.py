"""Servidor estático da interface (só para desenvolvimento). Uso: python serve.py [porta]

Faz o mesmo que `python -m http.server` nesta pasta, com duas diferenças: os tipos de `.js` e `.wasm`
são fixos (no Windows o registro às vezes devolve text/plain e o navegador recusa o módulo) e nada fica
em cache, para um `build.ps1` novo aparecer no próximo F5.

Também responde `/local/squire`: o equipamento do Squire na resposta da conta que o PoB grava neste PC ao importar o
personagem. Só lê esse arquivo, só devolve essa parte, e só para a página servida daqui (confere Host e Sec-Fetch-Site).

E `POST /local/farm/update`: roda modules/farm/track.py, que busca os preços do momento no poe.ninja. Um de cada vez, e no
máximo um a cada 10 minutos, por mais abas que peçam.
"""
import functools
import http.server
import json
import os
import pathlib
import subprocess
import sys
import threading
import time


POB_FILE = pathlib.Path(os.environ.get("APPDATA", "")) / "Path of Building Community (PoE2)" / "poe_api_response.json"


def squire():
    """As peças e as gems do Squire do último personagem importado no PoB, ou None."""
    try:
        c = json.loads(POB_FILE.read_text(encoding="utf-8")).get("character") or {}
        if not c.get("squire"):
            return None
        gems = [g for g in c.get("skills") or [] if g.get("typeLine") == "Summon Squire"]
        return {"character": {**{k: c.get(k) for k in ("class", "level", "squire")}, "skills": gems}, "saved": int(POB_FILE.stat().st_mtime * 1000)}
    except (OSError, ValueError, AttributeError):
        return None


TRACK = pathlib.Path(__file__).resolve().parent / "modules/farm/track.py"
tracking = threading.Lock()
tracked = -1e9


def track():
    """Atualiza os preços da aba Farm. {"ok", "message"}; enquanto outra aba atualiza, espera a dela."""
    global tracked
    if not TRACK.exists():
        return {"ok": False, "message": "sem track.py"}
    with tracking:
        if time.monotonic() - tracked < 600:
            return {"ok": True, "message": "recente"}
        try:
            run = subprocess.run([sys.executable, str(TRACK)], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180)
        except (OSError, subprocess.TimeoutExpired) as e:
            return {"ok": False, "message": type(e).__name__}
        if run.returncode == 0:
            tracked = time.monotonic()
        lines = (run.stdout if run.returncode == 0 else run.stderr).strip().splitlines()
        return {"ok": run.returncode == 0, "message": lines[-1][:200] if lines else ""}


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".wasm": "application/wasm",
        ".json": "application/json",
        ".css": "text/css",
    }

    def own_page(self):
        port = self.server.server_address[1]
        return self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}") and self.headers.get("Sec-Fetch-Site", "same-origin") == "same-origin"

    def answer(self, value):
        body = json.dumps(value).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.partition("?")[0] == "/local/farm/stash-catalog":
            from modules.farm import stash_catalog
            return stash_catalog.handle(self)
        if self.path in ("/local/farm/sekhemas", "/local/farm/sekhemas/live", "/local/farm/sekhemas/catalog"):
            from modules.farm import sekhemas
            return sekhemas.handle(self)
        if self.path == "/local/central/status":
            return self.answer({"ok": True, "version": 1})
        if self.path != "/local/squire":
            return super().do_GET()
        return self.answer(squire()) if self.own_page() else self.send_error(403)

    def do_POST(self):
        if self.path == "/local/farm/stash-catalog":
            from modules.farm import stash_catalog
            return stash_catalog.handle(self)
        if self.path in ("/local/farm/sekhemas", "/local/farm/sekhemas/read"):
            from modules.farm import sekhemas
            return sekhemas.handle(self)
        if self.path == "/local/radar":
            from modules.radar import service
            return service.handle(self)
        if self.path.startswith("/local/central/"):
            import session_control
            return session_control.handle(self)
        if self.path != "/local/farm/update":
            return self.send_error(404)
        # O cabeçalho próprio obriga o navegador a pedir licença antes (CORS), e daqui nunca sai: outro site não chama isto.
        if not self.own_page() or self.headers.get("X-Hideout") != "farm":
            return self.send_error(403)
        return self.answer(track())

    def end_headers(self):
        self.send_header("Content-Security-Policy", "frame-ancestors 'self'")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
    here = pathlib.Path(__file__).resolve().parent
    if sys.platform == "win32":
        http.server.ThreadingHTTPServer.allow_reuse_address = False
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=str(here)))
    server.silent_launcher = "--central" in sys.argv[2:]
    if port == 8790 and (here.parents[1] / "data/hideout/radar.dpapi").is_file():
        from modules.radar.service import radar
        radar.start(auto=True)
    print(f"http://127.0.0.1:{port}/  (Ctrl+C encerra)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
