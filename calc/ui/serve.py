"""Servidor estático da interface (só para desenvolvimento). Uso: python serve.py [porta]

Faz o mesmo que `python -m http.server` nesta pasta, com duas diferenças: os tipos de `.js` e `.wasm`
são fixos (no Windows o registro às vezes devolve text/plain e o navegador recusa o módulo) e nada fica
em cache, para um `build.ps1` novo aparecer no próximo F5.
"""
import functools
import http.server
import pathlib
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".wasm": "application/wasm",
        ".json": "application/json",
        ".css": "text/css",
    }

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
