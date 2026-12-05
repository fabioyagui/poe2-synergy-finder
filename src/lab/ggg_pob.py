"""Baixa o personagem da conta GGG com a sessão OAuth do Path of Building 2 instalado (decisão do autor, 2026-12-05).

O PoB 2 guarda em `Documents/Path of Building (PoE2)/Settings.xml` (`<Accounts lastToken lastRefreshToken tokenExpiry>`)
o token da sua própria aplicação OAuth (`client_id=pob`, escopos account:profile/leagues/characters/trade). Este
módulo faz o que `Classes/PoEAPI.lua` do PoB faz: renova o token vencido em `https://www.pathofexile.com/oauth/token`
(`grant_type=refresh_token`), grava o token novo de volta no Settings.xml (senão o PoB perde a sessão, porque o
refresh token antigo deixa de valer) e chama `https://api.pathofexile.com/character/poe2[/<nome>]` com `Bearer`.
Um 401 renova uma vez e tenta de novo; 429 devolve o tempo de espera. O JSON vai para `snapshot_import.save_snapshot`.

Limites: é a identidade do PoB usada fora do PoB (o autor assumiu; ver docs/2026-12-05-importar-personagem-consertar.md).
Sem Settings.xml, sem token ou com a renovação recusada, o erro diz para autorizar a conta no PoB 2 (Import tab).
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

TOKEN_URL = "https://www.pathofexile.com/oauth/token"
API_BASE = "https://api.pathofexile.com"
CLIENT_ID = "pob"
# A GGG pede que clientes OAuth se identifiquem pelo client_id; a sessão é a do PoB, e o resto diz quem chama.
USER_AGENT = "OAuth pob/2 (PoE2 Synergy Finder local; token do Path of Building 2 instalado)"
TIMEOUT = 20
_ACCOUNTS_RE = re.compile(r"<Accounts\b([^>]*?)(/?)>")
_ATTR_RE = re.compile(r'([A-Za-z_]+)="([^"]*)"')


def settings_path() -> Path | None:
    home = Path(os.environ.get("USERPROFILE", Path.home()))
    for candidate in (home / "OneDrive" / "Documents" / "Path of Building (PoE2)" / "Settings.xml",
                      home / "Documents" / "Path of Building (PoE2)" / "Settings.xml"):
        if candidate.is_file():
            return candidate
    return None


def read_tokens(path: Path | None = None) -> dict:
    """{token, refresh, expiry, path}; ValueError sem Settings.xml ou sem conta autorizada no PoB."""
    path = path or settings_path()
    if path is None:
        raise ValueError("Settings.xml do PoB 2 não encontrado (Documents/Path of Building (PoE2)); abra o PoB 2 uma vez")
    text = path.read_text(encoding="utf-8")
    m = _ACCOUNTS_RE.search(text)
    attrs = dict(_ATTR_RE.findall(m.group(1))) if m else {}
    token, refresh = attrs.get("lastToken") or "", attrs.get("lastRefreshToken") or ""
    if not token or not refresh:
        raise ValueError("o PoB 2 não tem conta GGG autorizada: no PoB, Import/Export Build → Import from website → autorize a conta")
    return {"token": token, "refresh": refresh, "expiry": int(float(attrs.get("tokenExpiry") or 0)), "path": path}


def write_tokens(path: Path, token: str, refresh: str, expiry: int) -> None:
    """Troca só os atributos do elemento <Accounts>, mantendo o resto do arquivo como o PoB o escreveu."""
    text = path.read_text(encoding="utf-8")
    new_tag = f'<Accounts lastToken="{token}" lastRefreshToken="{refresh}" tokenExpiry="{int(expiry)}"'

    def repl(m):
        return new_tag + m.group(2) + ">"
    out, n = _ACCOUNTS_RE.subn(repl, text, count=1)
    if n != 1:
        raise ValueError("Settings.xml sem o elemento <Accounts>")
    path.write_text(out, encoding="utf-8")


def _http(url: str, data: bytes | None = None, headers: dict | None = None) -> tuple[int, dict, dict]:
    req = urllib.request.Request(url, data=data, method="POST" if data is not None else "GET",
                                 headers={"User-Agent": USER_AGENT, "Accept": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, json.loads(r.read().decode("utf-8") or "{}"), dict(r.headers)
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode("utf-8") or "{}")
        except Exception:
            body = {}
        return e.code, body, dict(e.headers)


def refresh_token(tokens: dict) -> dict:
    form = urllib.parse.urlencode({"client_id": CLIENT_ID, "grant_type": "refresh_token", "refresh_token": tokens["refresh"]}).encode()
    status, body, _ = _http(TOKEN_URL, form, {"Content-Type": "application/x-www-form-urlencoded"})
    if status != 200 or not body.get("access_token"):
        raise ValueError(f"a GGG não renovou o token do PoB (HTTP {status} {body.get('error') or ''}): "
                         "no PoB 2, Import from website → autorize a conta de novo")
    new = {"token": body["access_token"], "refresh": body.get("refresh_token") or tokens["refresh"],
           "expiry": int(time.time()) + int(body.get("expires_in") or 0), "path": tokens["path"]}
    write_tokens(new["path"], new["token"], new["refresh"], new["expiry"])
    return new


def _get(endpoint: str, tokens: dict, retried: bool = False) -> tuple[dict, dict]:
    if tokens["expiry"] <= time.time() + 30:
        tokens = refresh_token(tokens)
    status, body, headers = _http(API_BASE + endpoint, headers={"Authorization": "Bearer " + tokens["token"]})
    if status == 401 and not retried:
        return _get(endpoint, refresh_token(tokens), retried=True)
    if status == 429:
        wait = headers.get("Retry-After") or headers.get("retry-after") or "?"
        raise ValueError(f"limite de pedidos da API da GGG: espere {wait} s")
    if status == 404:
        raise ValueError(f"a API da GGG não achou {endpoint} (nome do personagem errado, ou de outra conta)")
    if status != 200:
        raise ValueError(f"API da GGG respondeu HTTP {status} em {endpoint}: {body.get('error') or body}")
    return body, tokens


def list_characters() -> list[dict]:
    """Personagens da conta (`/character/poe2`): name, class, level, league, current."""
    body, _ = _get("/character/poe2", read_tokens())
    return [{"nome": c.get("name"), "classe": c.get("class"), "nivel": c.get("level"), "liga": c.get("league"),
             "atual": bool(c.get("current"))} for c in body.get("characters") or []]


def fetch_character(name: str) -> dict:
    """O JSON do `Get Character` (`{"character": {...}}`), o mesmo que o ImportTab do PoB recebe."""
    name = str(name or "").strip()
    if not name:
        raise ValueError("nome do personagem vazio")
    body, _ = _get("/character/poe2/" + urllib.parse.quote(name), read_tokens())
    if not isinstance(body.get("character"), dict):
        raise ValueError("resposta da GGG sem o objeto character")
    return body


def status() -> dict:
    try:
        t = read_tokens()
        return {"ok": True, "settings": str(t["path"]), "vencido": t["expiry"] <= time.time(), "expira_em": t["expiry"]}
    except ValueError as e:
        return {"ok": False, "erro": str(e)}
