"""Servidor estático da interface (só para desenvolvimento). Uso: python serve.py [porta]

Faz o mesmo que `python -m http.server` nesta pasta, com duas diferenças: os tipos de `.js` e `.wasm`
são fixos (no Windows o registro às vezes devolve text/plain e o navegador recusa o módulo) e nada fica
em cache, para um `build.ps1` novo aparecer no próximo F5.

Também responde `/local/squire`: o equipamento do Squire na resposta da conta que o PoB grava neste PC ao importar o
personagem. Só lê esse arquivo, só devolve essa parte, e só para a página servida daqui (confere Host e Sec-Fetch-Site).
"""
import functools
import http.server
import json
import os
import pathlib
import sys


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


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".wasm": "application/wasm",
        ".json": "application/json",
        ".css": "text/css",
    }

    def do_GET(self):
        if self.path != "/local/squire":
            return super().do_GET()
        port = self.server.server_address[1]
        if self.headers.get("Host") not in (f"127.0.0.1:{port}", f"localhost:{port}") or self.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin":
            return self.send_error(403)
        body = json.dumps(squire()).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
    here = pathlib.Path(__file__).resolve().parent
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=str(here)))
    print(f"http://127.0.0.1:{port}/  (Ctrl+C encerra)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
