"""Modo celular: só a página Farm, na rede de casa, com senha.

`python -m src.farm.remote` (ou `START_FARM_CELULAR.bat`) abre um servidor próprio, separado do Finder, na porta
8789 (a 8788 é a do PoE 1). Ele não conhece o resto do Finder: serve só a página Farm (recortada do `web/index.html`,
para não haver duas cópias), os arquivos dela e `POST /api/farm/<ação>`. Terminal, PoB, builds e importações não existem aqui; qualquer
outro caminho dá 404.

Senha: gerada na primeira vez e guardada em `data/farm_celular.json` (fora do git); `--nova-senha` troca e derruba os
celulares já conectados. O link mostrado na janela leva a senha (`?t=`); ao abrir, o servidor grava um cookie
HttpOnly/SameSite=Strict derivado da senha e tira a senha da barra de endereço. Tentativas erradas demais de um
mesmo endereço bloqueiam por alguns minutos.

Limites: HTTP sem TLS. Na rede de casa, alguém na mesma rede poderia ler o tráfego; pelo Tailscale o túnel já é
cifrado. Ligue só quando for usar.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import re
import secrets
import socket
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from src import storage
from src.farm import service

PORT = 8789
WEB = storage.ROOT / "web"
CONFIG = storage.DATA / "farm_celular.json"
COOKIE = "farm_sessao"
MAX_BODY = 64_000
MAX_FAILS, LOCK_SECONDS = 8, 300
STATIC = {"/farm.js": ("farm.js", "application/javascript; charset=utf-8"),
          "/farm.css": ("farm.css", "text/css; charset=utf-8"),
          "/farm-atlas.js": ("farm-atlas.js", "application/javascript; charset=utf-8"),
          "/farm-atlas.css": ("farm-atlas.css", "text/css; charset=utf-8"),
          "/style.css": ("style.css", "text/css; charset=utf-8")}
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; "
       "frame-ancestors 'none'; base-uri 'none'; form-action 'self'")


# ---------- senha ----------

def load_token(new: bool = False, path=None) -> str:
    path = path or CONFIG
    if not new and path.exists():
        try:
            token = json.loads(path.read_text(encoding="utf-8")).get("senha")
            if isinstance(token, str) and len(token) >= 10:
                return token
        except Exception:
            pass
    token = secrets.token_urlsafe(9)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"senha": token, "criada": time.strftime("%Y-%m-%d %H:%M")}), encoding="utf-8")
    return token


def session_value(token: str) -> str:
    """Valor do cookie: derivado da senha, vale entre reinícios e cai quando a senha muda."""
    return hmac.new(token.encode(), b"farm-celular-sessao", hashlib.sha256).hexdigest()


# ---------- página ----------

def farm_section(index_html: str) -> str:
    m = re.search(r'<section id="farmWorkspace".*?</section>\s*(?=<section id="buildWorkspace")', index_html, re.S)
    if not m:
        raise RuntimeError("web/index.html sem a seção farmWorkspace")
    return m.group(0).replace(' class="farm-workspace" hidden>', ' class="farm-workspace farm-remote">', 1)


def _shell(title: str, body: str) -> bytes:
    return f"""<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/farm.css">
<script src="/farm.js" defer></script>
<link rel="stylesheet" href="/farm-atlas.css"><script src="/farm-atlas.js" defer></script></head>
<body class="farm-remote-body">
<header class="farm-remote-top"><strong>POE2 <span>FARM</span></strong>{body[0]}</header>
{body[1]}
</body></html>""".encode("utf-8")


def page() -> bytes:
    html = (WEB / "index.html").read_text(encoding="utf-8")
    logout = '<form method="post" action="/sair"><button class="text-button" type="submit">Sair</button></form>'
    return _shell("PoE2 · Farm", (logout, farm_section(html)))


def login_page(error: str = "") -> bytes:
    msg = f'<p class="data-error">{error}</p>' if error else ""
    form = f"""<main class="farm-login"><span class="eyebrow">MODO CELULAR</span><h1>Farm</h1>
<p class="muted">Digite a senha que aparece na janela do modo celular no PC.</p>{msg}
<form method="post" action="/entrar"><label>Senha<input name="senha" type="password" autocomplete="current-password" required autofocus></label>
<button class="primary" type="submit">Entrar</button></form></main>"""
    return _shell("PoE2 · Farm · entrar", ("", form))


# ---------- servidor ----------

class Guard:
    """Contador de tentativas erradas por endereço."""

    def __init__(self):
        self.fails: dict[str, tuple[int, float]] = {}
        self.lock = threading.Lock()

    def blocked(self, ip: str) -> bool:
        with self.lock:
            n, until = self.fails.get(ip, (0, 0.0))
            return n >= MAX_FAILS and time.time() < until

    def fail(self, ip: str) -> None:
        with self.lock:
            n, until = self.fails.get(ip, (0, 0.0))
            if until and time.time() >= until:
                n = 0
            n += 1
            self.fails[ip] = (n, time.time() + LOCK_SECONDS)

    def ok(self, ip: str) -> None:
        with self.lock:
            self.fails.pop(ip, None)


def make_handler(token: str, guard: Guard | None = None):
    guard = guard or Guard()
    cookie_value = session_value(token)

    class Handler(BaseHTTPRequestHandler):
        server_version = "PoE2FarmCelular"
        sys_version = ""

        def log_message(self, fmt, *args):  # silencioso; entradas e bloqueios são impressos à parte
            pass

        def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Content-Security-Policy", CSP)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json(self, payload, code: int = 200):
            self._send(code, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

        def _redirect(self, where: str, cookie: str | None = None):
            extra = {"Location": where}
            if cookie is not None:
                extra["Set-Cookie"] = cookie
            self._send(303, b"", "text/plain; charset=utf-8", extra)

        def _authed(self) -> bool:
            raw = self.headers.get("Cookie") or ""
            for part in raw.split(";"):
                k, _, v = part.strip().partition("=")
                if k == COOKIE and hmac.compare_digest(v, cookie_value):
                    return True
            return False

        def _login_cookie(self) -> str:
            return f"{COOKIE}={cookie_value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000"

        def _check_token(self, given: str) -> bool:
            ip = self.client_address[0]
            if guard.blocked(ip):
                return False
            if given and hmac.compare_digest(given, token):
                guard.ok(ip)
                print(f"[farm celular] entrada de {ip}", flush=True)
                return True
            guard.fail(ip)
            if guard.blocked(ip):
                print(f"[farm celular] {ip} bloqueado por {LOCK_SECONDS // 60} min (senha errada demais)", flush=True)
            return False

        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            try:
                url = urlparse(self.path)
                if url.path in STATIC:
                    name, ctype = STATIC[url.path]
                    return self._send(200, (WEB / name).read_bytes(), ctype)
                if url.path.startswith("/game-art/") and url.path.endswith(".png") and self._authed():
                    from src.farm import gamedata
                    f = gamedata.art_file(url.path[len("/game-art/"):-4])
                    if f:
                        return self._send(200, f.read_bytes(), "image/png")
                if url.path != "/":
                    return self._send(404, b"Nao encontrado.", "text/plain; charset=utf-8")
                given = (parse_qs(url.query).get("t") or [""])[0]
                if given:
                    if self._check_token(given):
                        return self._redirect("/", self._login_cookie())
                    return self._send(403, login_page(self._fail_msg()), "text/html; charset=utf-8")
                if not self._authed():
                    return self._send(200, login_page(), "text/html; charset=utf-8")
                return self._send(200, page(), "text/html; charset=utf-8")
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception:
                traceback.print_exc()
                self._send(500, b"Falha no servidor.", "text/plain; charset=utf-8")

        def _fail_msg(self) -> str:
            if guard.blocked(self.client_address[0]):
                return f"Senha errada demais. Tente de novo em {LOCK_SECONDS // 60} minutos."
            return "Senha errada."

        def _body(self) -> bytes:
            size = int(self.headers.get("Content-Length") or 0)
            if not 0 <= size <= MAX_BODY:
                raise ValueError("Pedido grande demais.")
            return self.rfile.read(size) if size else b""

        def _same_origin(self) -> bool:
            origin = self.headers.get("Origin")
            host = self.headers.get("Host") or ""
            return origin is None or origin == f"http://{host}"

        def do_POST(self):
            try:
                url = urlparse(self.path)
                # Ler o corpo antes de qualquer recusa: resposta com corpo não lido faz o Windows abortar a conexão.
                raw = self._body()
                if not self._same_origin():
                    return self._json({"error": "Origem inválida."}, 403)
                if url.path == "/entrar":
                    given = (parse_qs(raw.decode("utf-8", "replace")).get("senha") or [""])[0]
                    if self._check_token(given):
                        return self._redirect("/", self._login_cookie())
                    return self._send(403, login_page(self._fail_msg()), "text/html; charset=utf-8")
                if url.path == "/sair":
                    return self._redirect("/", f"{COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0")
                if not url.path.startswith("/api/farm/"):
                    return self._json({"error": "Não encontrado."}, 404)
                if not self._authed():
                    return self._json({"error": "Entre de novo com a senha (recarregue a página)."}, 401)
                if self.headers.get("X-Local-App") != "poe2-explorer":
                    return self._json({"error": "Pedido fora da página Farm."}, 403)
                params = json.loads(raw.decode("utf-8")) if raw else {}
                return self._json(service.handle(url.path[len("/api/farm/"):], params if isinstance(params, dict) else {}))
            except (BrokenPipeError, ConnectionResetError):
                pass
            except (ValueError, json.JSONDecodeError) as e:
                self._json({"error": str(e)}, 400)
            except Exception:
                traceback.print_exc()
                self._json({"error": "Falha no servidor. Veja a janela do modo celular no PC."}, 500)

    return Handler


def local_addresses() -> list[str]:
    """IPv4 deste PC na rede (o da rota padrão primeiro; Tailscale = 100.x)."""
    found = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # UDP sem envio: só escolhe a interface da rota
        found.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if ip not in found and not ip.startswith("127."):
                found.append(ip)
    except OSError:
        pass
    return found


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m src.farm.remote", description="Modo celular da página Farm.")
    ap.add_argument("--porta", type=int, default=PORT)
    ap.add_argument("--host", default="0.0.0.0", help="endereço de escuta (padrão: todas as interfaces)")
    ap.add_argument("--nova-senha", action="store_true", help="gera outra senha e desconecta os celulares")
    a = ap.parse_args(argv)
    token = load_token(new=a.nova_senha)
    server = ThreadingHTTPServer((a.host, a.porta), make_handler(token))
    print("\n  MODO CELULAR DA PÁGINA FARM (só o Farm; o resto do Finder não fica exposto)\n")
    print(f"  Senha: {token}\n")
    ips = local_addresses()
    for ip in ips:
        tag = "  (Tailscale)" if ip.startswith("100.") else ""
        print(f"  No celular, na mesma rede:  http://{ip}:{a.porta}/?t={token}{tag}")
    if not ips:
        print(f"  Não achei o IP deste PC; use http://<ip-do-pc>:{a.porta}/ e a senha acima.")
    print("\n  Se o Windows perguntar sobre o firewall, permita só em redes privadas.")
    print("  HTTP sem cifra: use em casa ou pelo Tailscale. Feche esta janela para desligar.\n", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
