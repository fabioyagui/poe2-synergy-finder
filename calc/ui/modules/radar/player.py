"""Origem separada para o SDK do player. Sem arquivos, tokens ou rotas do Hideout."""
import http.server
import threading
from pathlib import Path

_server = None
_lock = threading.Lock()


class Player(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        port = self.server.server_port
        if (self.headers.get("Host") not in {f"localhost:{port}", f"127.0.0.1:{port}"}
                or self.path not in ("/", "/?auto") or self.headers.get("Sec-Fetch-Dest") != "iframe"):
            return self.send_error(403)
        page = Path(__file__).with_name("player.html").read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy",
                         "frame-ancestors http://localhost:8790 http://127.0.0.1:8790; "
                         "default-src 'none'; script-src https://player.twitch.tv 'unsafe-inline'; "
                         "frame-src https://player.twitch.tv; style-src 'unsafe-inline'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(page)


def open_player():
    global _server
    with _lock:
        if not _server:
            _server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Player)
            threading.Thread(target=_server.serve_forever, name="RadarPlayer", daemon=True).start()
        return _server.server_port
