"""Conhecimento das mecânicas de liga do PoE 2 (2026-12-11): fichas editáveis, uma por mecânica.

Cada mecânica é um arquivo Markdown em `conhecimento/mecanicas/<slug>.md` (versionado no git, editável pela página
Mecânicas e à mão): um cabeçalho `chave: valor` entre linhas `---` e as seções fixas de `SECOES` (o que é, como entrar,
setup, como rodar, o que cai, dicas e armadilhas, fontes). O texto marca o que ainda não foi confirmado no jogo com
`[VERIFY]`; a página conta essas marcas por ficha. O que a ficha diz vem das fontes listadas na seção Fontes, com data.

A mecânica da liga atual é uma ficha como as outras, com `estado: liga`; `_ligas.json` diz qual é a liga atual e guarda
o histórico (liga, versão, início, fim, ficha da mecânica e o destino dela: permanente, removida ou pendente). `nova_liga`
fecha a liga atual no histórico e abre uma ficha vazia para a próxima: a maioria das mecânicas de liga vira conteúdo
permanente, e a ficha continua a mesma.

Cada ficha pode apontar para uma mecânica da aba Mecânicas da Farm (`farm: <id>` de `src.farm.mecanicas.CATALOGO`): a
página mostra entrada, saídas, alavancas, o que contar e as passivas de Atlas Master daquele registro em vez de repetir.
As observações do autor ficam fora do git, em `private/mecanicas/<slug>.md` (uma por ficha, texto livre).
"""
from __future__ import annotations

import json
import re
import threading
import time
import unicodedata
from pathlib import Path

from src import storage

PASTA = storage.ROOT / "conhecimento" / "mecanicas"
LIGAS = PASTA / "_ligas.json"
PRIVADO = storage.ROOT / "private" / "mecanicas"
_lock = threading.RLock()

# (chave, título da seção no Markdown, dica para a ficha vazia)
SECOES = [
    ("o_que_e", "O que é", "Resumo em duas ou três frases: o que o jogador vê e o que a mecânica pede dele."),
    ("como_entrar", "Como entrar", "Mapa, Precursor Tablet, nó do atlas, item consumido (Breachstone, Logbook, Inscribed Ultimatum)."),
    ("setup", "Setup", "Passivas do atlas, Atlas Master e passivas, Tablets, modificadores de Waystone que valem; o que a build precisa aguentar."),
    ("como_rodar", "Como rodar", "Rotação dentro do mapa: o que fazer primeiro, o que evitar, quando parar."),
    ("o_que_cai", "O que cai e como vira moeda", "Saídas, onde vendem (exchange, trade), o que fica parado; preço sempre com liga e data."),
    ("dicas", "Dicas e armadilhas", "O que custa caro aprender no jogo; bugs e mudanças de patch que mudam a rotina."),
    ("fontes", "Fontes", "Uma por linha: `- AAAA-MM-DD · tipo (notas | guia | vídeo | wiki | jogo) · autor, título · URL · confirmado | [VERIFY]`."),
]
CHAVES = {k for k, _, _ in SECOES}
TITULOS = {k: t for k, t, _ in SECOES}
ESTADOS = ("liga", "permanente", "removida", "pendente")
ESTADOS_TEXTO = {"liga": "mecânica da liga atual", "permanente": "virou conteúdo permanente",
                 "removida": "saiu do jogo", "pendente": "destino a confirmar [VERIFY]"}
GRUPOS = {
    "liga": "Mecânicas de liga no atlas",
    "mapa": "Conteúdo do mapa",
    "chefes": "Chefes e progressão do atlas",
    "fora": "Fora dos mapas",
    "passadas": "Ligas passadas",
}
META_CHAVES = ("nome", "grupo", "farm", "estado", "liga_origem", "destino", "atualizado", "resumo")
VERIFY = re.compile(r"\[VERIFY[^\]]*\]")
DATA = re.compile(r"\d{4}-\d{2}-\d{2}")
URL = re.compile(r"https?://\S+")


def slug(nome: str) -> str:
    plain = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-") or "mecanica"


def _norm(texto: str) -> str:
    plain = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", plain.lower()).strip()


_TITULO_PARA_CHAVE = {_norm(t): k for k, t, _ in SECOES}


# ---------- leitura e escrita do Markdown ----------

def parse(texto: str) -> dict:
    """Markdown da ficha -> {meta, secoes, extras}. Seções desconhecidas ficam em `extras` e são preservadas."""
    meta: dict = {}
    body = texto
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n?", texto, re.S)
    if m:
        for line in m.group(1).splitlines():
            mm = re.match(r"^([A-Za-z_][\w-]*)\s*:\s*(.*)$", line)
            if mm:
                meta[mm.group(1)] = mm.group(2).strip()
        body = texto[m.end():]
    secoes = {k: "" for k in CHAVES}
    extras: list[tuple[str, str]] = []
    cur = None
    buf: list[str] = []
    intro: list[str] = []

    def flush():
        txt = "\n".join(buf).strip("\n")
        if cur is None:
            intro.append(txt)
        elif cur in CHAVES:
            secoes[cur] = txt
        else:
            extras.append((cur, txt))

    for line in body.splitlines():
        h = re.match(r"^##\s+(.+?)\s*$", line)
        if h:
            flush()
            buf = []
            title = h.group(1)
            cur = _TITULO_PARA_CHAVE.get(_norm(title), title)
            continue
        buf.append(line)
    flush()
    if intro and any(x.strip() for x in intro) and "resumo" not in meta:
        meta["resumo"] = " ".join(x.strip() for x in intro if x.strip())
    return {"meta": meta, "secoes": secoes, "extras": extras}


def render(meta: dict, secoes: dict, extras: list | None = None) -> str:
    out = ["---"]
    for k in META_CHAVES:
        v = meta.get(k)
        if v not in (None, ""):
            out.append(f"{k}: {v}")
    for k, v in meta.items():
        if k not in META_CHAVES and v not in (None, ""):
            out.append(f"{k}: {v}")
    out.append("---")
    out.append("")
    for k, titulo, _ in SECOES:
        out.append(f"## {titulo}")
        out.append("")
        txt = str(secoes.get(k) or "").strip("\n")
        if txt:
            out.append(txt)
            out.append("")
    for titulo, txt in extras or []:
        out.append(f"## {titulo}")
        out.append("")
        if txt:
            out.append(txt)
            out.append("")
    return "\n".join(out).rstrip("\n") + "\n"


def _arquivo(s: str) -> Path:
    s = slug(s)
    return PASTA / f"{s}.md"


def _ler(s: str) -> dict:
    f = _arquivo(s)
    if not f.is_file():
        raise ValueError(f"ficha não encontrada: {s}")
    d = parse(f.read_text(encoding="utf-8"))
    d["slug"] = f.stem
    d["arquivo"] = str(f)
    return d


def _escrever(s: str, meta: dict, secoes: dict, extras: list | None = None) -> Path:
    PASTA.mkdir(parents=True, exist_ok=True)
    f = _arquivo(s)
    f.write_text(render(meta, secoes, extras), encoding="utf-8")
    return f


def _ligas() -> dict:
    if not LIGAS.is_file():
        return {"atual": None, "historico": []}
    d = json.loads(LIGAS.read_text(encoding="utf-8"))
    d.setdefault("atual", None)
    d.setdefault("historico", [])
    return d


def _salvar_ligas(d: dict):
    PASTA.mkdir(parents=True, exist_ok=True)
    LIGAS.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


# ---------- leitura das fontes e das marcas ----------

def fontes(texto: str) -> list[dict]:
    """Linhas `- ...` da seção Fontes: data, URL, confirmado/hipótese."""
    out = []
    for line in (texto or "").splitlines():
        line = line.strip()
        if not line.startswith("-"):
            continue
        t = line[1:].strip()
        d = DATA.search(t)
        u = URL.search(t)
        hip = bool(VERIFY.search(t))
        conf = "confirmado" in t.lower() and not hip
        out.append({"texto": t, "data": d.group(0) if d else None, "url": u.group(0).rstrip(").,") if u else None,
                    "confirmado": conf, "hipotese": hip})
    return out


def _contagem_verify(secoes: dict) -> int:
    return sum(len(VERIFY.findall(v or "")) for v in secoes.values())


def _farm_catalogo() -> dict[str, dict]:
    from src.farm import mecanicas as fm
    return {m["id"]: m for m in fm.CATALOGO}


def _farm_detalhe(fid: str) -> dict | None:
    """Registro da aba Mecânicas da Farm (sem preços) para a ficha não repetir entrada, saídas e alavancas."""
    if not fid:
        return None
    from src.farm import mecanicas as fm
    try:
        cat = fm.catalogo(com_precos=False)
    except Exception:  # cliente do jogo ausente: fica só o catálogo escrito à mão
        row = _farm_catalogo().get(fid)
        return dict(row, mestres=[], medir=fm.MEDIR_BASE + row["contar"]) if row else None
    return next((m for m in cat["mecanicas"] if m["id"] == fid), None)


# ---------- ações ----------

def _nota_privada(s: str) -> str:
    f = PRIVADO / f"{slug(s)}.md"
    return f.read_text(encoding="utf-8") if f.is_file() else ""


def ficha(s: str) -> dict:
    d = _ler(s)
    meta, secoes = d["meta"], d["secoes"]
    farm = _farm_detalhe(meta.get("farm", ""))
    if farm:
        farm = {k: v for k, v in farm.items() if k not in ("precos", "icone_arte", "fundo_arte")}
    ligas = _ligas()
    hist = [l for l in ligas["historico"] if l.get("mecanica") == d["slug"]]
    atual = ligas["atual"] if ligas["atual"] and ligas["atual"].get("mecanica") == d["slug"] else None
    return {"slug": d["slug"], "arquivo": d["arquivo"], "meta": meta, "secoes": secoes,
            "extras": [{"titulo": t, "texto": x} for t, x in d["extras"]],
            "farm": farm, "fontes": fontes(secoes.get("fontes", "")), "verify": _contagem_verify(secoes),
            "nota": _nota_privada(d["slug"]), "liga_atual": atual, "ligas": hist,
            "secoes_def": [{"chave": k, "titulo": t, "dica": h} for k, t, h in SECOES]}


def lista() -> dict:
    ligas = _ligas()
    cat = _farm_catalogo()
    rows = []
    usados = set()
    for f in sorted(PASTA.glob("*.md")) if PASTA.is_dir() else []:
        if f.name.startswith("_") or f.name.lower() == "readme.md":
            continue
        d = parse(f.read_text(encoding="utf-8"))
        meta, secoes = d["meta"], d["secoes"]
        fid = meta.get("farm", "")
        if fid:
            usados.add(fid)
        grupo = meta.get("grupo") or (cat[fid]["grupo"] if fid in cat else "passadas")
        if grupo not in GRUPOS:
            grupo = "passadas"
        preenchidas = sum(1 for k in CHAVES if k != "fontes" and (secoes.get(k) or "").strip())
        rows.append({"slug": f.stem, "nome": meta.get("nome") or f.stem, "grupo": grupo, "farm": fid or None,
                     "farm_nome": cat[fid]["nome"] if fid in cat else None, "estado": meta.get("estado") or "permanente",
                     "liga_origem": meta.get("liga_origem") or None, "resumo": meta.get("resumo") or "",
                     "atualizado": meta.get("atualizado") or None, "verify": _contagem_verify(secoes),
                     "fontes": len(fontes(secoes.get("fontes", ""))), "preenchidas": preenchidas,
                     "total_secoes": len(SECOES) - 1, "tem_nota": (PRIVADO / f"{f.stem}.md").is_file()})
    sem_ficha = [{"id": m["id"], "nome": m["nome"], "grupo": m["grupo"], "resumo": m["resumo"]}
                 for m in cat.values() if m["id"] not in usados and m["grupo"] != "mercado"]
    atual = ligas["atual"]
    if atual:
        atual = dict(atual, ficha=next((r for r in rows if r["slug"] == atual.get("mecanica")), None))
    return {"ligas": {"atual": atual, "historico": ligas["historico"]}, "mecanicas": rows, "farm_sem_ficha": sem_ficha,
            "grupos": GRUPOS, "estados": {k: ESTADOS_TEXTO[k] for k in ESTADOS},
            "secoes": [{"chave": k, "titulo": t, "dica": h} for k, t, h in SECOES],
            "pasta": str(PASTA), "privado": str(PRIVADO)}


def _hoje() -> str:
    return time.strftime("%Y-%m-%d")


def salvar(p: dict) -> dict:
    s = slug(str(p.get("slug") or ""))
    if not s or not _arquivo(s).is_file():
        raise ValueError(f"ficha não encontrada: {p.get('slug')!r} (use criar)")
    d = _ler(s)
    meta = dict(d["meta"])
    novo_meta = p.get("meta") if isinstance(p.get("meta"), dict) else {}
    for k, v in novo_meta.items():
        if k == "atualizado":
            continue
        if k == "estado" and v and v not in ESTADOS:
            raise ValueError(f"estado inválido: {v!r} (use {', '.join(ESTADOS)})")
        if k == "grupo" and v and v not in GRUPOS:
            raise ValueError(f"grupo inválido: {v!r}")
        if k == "farm" and v and v not in _farm_catalogo():
            raise ValueError(f"mecânica da Farm desconhecida: {v!r}")
        if v in (None, ""):
            meta.pop(k, None)
        else:
            meta[k] = str(v).replace("\n", " ").strip()
    if not meta.get("nome"):
        raise ValueError("falta o nome")
    secoes = dict(d["secoes"])
    novas = p.get("secoes") if isinstance(p.get("secoes"), dict) else {}
    for k, v in novas.items():
        if k not in CHAVES:
            raise ValueError(f"seção desconhecida: {k!r}")
        secoes[k] = str(v or "").replace("\r\n", "\n").strip("\n")
    meta["atualizado"] = _hoje()
    _escrever(s, meta, secoes, d["extras"])
    return ficha(s)


def _modelo_da_farm(row: dict) -> dict:
    """Ficha inicial a partir do registro da Farm: só o que ele diz, marcado como pista a confirmar."""
    sec = {k: "" for k in CHAVES}
    sec["o_que_e"] = row["resumo"]
    sec["como_entrar"] = row["entrada"]
    sec["setup"] = "\n".join(f"- {a}" for a in row["alavancas"]) + "\n\nPassivas de Atlas Master: ver o registro da Farm ligado a esta ficha. [VERIFY] no jogo."
    sec["o_que_cai"] = row["saidas"] + ("\n\nExchange do poe.ninja: " + ", ".join(row["exchange"]) if row["exchange"] else
                                        "\n\nSem tipo próprio no exchange do poe.ninja: preço à mão, pelo trade.")
    sec["dicas"] = (row.get("verificar") or "") + ("\n" if row.get("verificar") else "") + \
        "Como rodar e armadilhas ainda não escritos: preencher com guia ou sessão no jogo. [VERIFY]"
    sec["fontes"] = f"- {_hoje()} · Finder · aba Mecânicas da Farm (src/farm/mecanicas.py), resumo escrito à mão · [VERIFY]"
    return sec


def criar(p: dict) -> dict:
    nome = str(p.get("nome") or "").strip()
    fid = str(p.get("farm") or "").strip()
    cat = _farm_catalogo()
    if fid and fid not in cat:
        raise ValueError(f"mecânica da Farm desconhecida: {fid!r}")
    if not nome:
        if not fid:
            raise ValueError("falta o nome")
        nome = cat[fid]["nome"]
    s = slug(str(p.get("slug") or nome))
    if _arquivo(s).is_file():
        raise ValueError(f"já existe a ficha {s}")
    grupo = str(p.get("grupo") or (cat[fid]["grupo"] if fid else "passadas"))
    if grupo not in GRUPOS:
        grupo = "passadas"
    estado = str(p.get("estado") or "permanente")
    if estado not in ESTADOS:
        raise ValueError(f"estado inválido: {estado!r}")
    meta = {"nome": nome, "grupo": grupo, "estado": estado, "atualizado": _hoje()}
    if fid:
        meta["farm"] = fid
    if p.get("liga_origem"):
        meta["liga_origem"] = str(p["liga_origem"]).strip()
    secoes = _modelo_da_farm(cat[fid]) if fid else {k: "" for k in CHAVES}
    _escrever(s, meta, secoes)
    return ficha(s)


def nota_salvar(p: dict) -> dict:
    s = slug(str(p.get("slug") or ""))
    if not s or not _arquivo(s).is_file():
        raise ValueError(f"ficha não encontrada: {p.get('slug')!r}")
    texto = str(p.get("texto") or "").replace("\r\n", "\n")
    f = PRIVADO / f"{s}.md"
    if texto.strip():
        PRIVADO.mkdir(parents=True, exist_ok=True)
        f.write_text(texto.rstrip("\n") + "\n", encoding="utf-8")
    elif f.is_file():
        f.unlink()
    return {"slug": s, "arquivo": str(f), "nota": texto if texto.strip() else "", "privado": True}


def nova_liga(p: dict) -> dict:
    """Fecha a liga atual no histórico (a ficha dela passa ao destino dado, `pendente` por padrão) e abre a próxima
    com uma ficha vazia em `estado: liga`."""
    nome = str(p.get("nome") or "").strip()
    if not nome:
        raise ValueError("falta o nome da liga")
    inicio = str(p.get("inicio") or _hoje()).strip()
    if not DATA.fullmatch(inicio):
        raise ValueError("inicio no formato AAAA-MM-DD")
    ligas = _ligas()
    atual = ligas["atual"]
    if atual and atual.get("nome", "").strip().lower() == nome.lower():
        raise ValueError(f"{nome} já é a liga atual")
    destino = str(p.get("destino_anterior") or "pendente")
    if destino not in ("permanente", "removida", "pendente"):
        raise ValueError("destino_anterior: permanente, removida ou pendente")
    if atual:
        fechada = dict(atual, fim=inicio, destino=destino)
        ligas["historico"].append(fechada)
        s_ant = atual.get("mecanica")
        if s_ant and _arquivo(s_ant).is_file():
            d = _ler(s_ant)
            meta = dict(d["meta"], estado=destino, destino=destino, atualizado=_hoje())
            if destino == "permanente" and meta.get("grupo") in (None, "", "passadas"):
                meta["grupo"] = "liga"
            _escrever(s_ant, meta, d["secoes"], d["extras"])
    mec_nome = str(p.get("mecanica_nome") or f"Mecânica da liga {nome}").strip()
    s = slug(str(p.get("mecanica_slug") or mec_nome))
    if _arquivo(s).is_file():
        d = _ler(s)
        meta = dict(d["meta"], estado="liga", liga_origem=nome, atualizado=_hoje())
        _escrever(s, meta, d["secoes"], d["extras"])
    else:
        meta = {"nome": mec_nome, "grupo": "passadas", "estado": "liga", "liga_origem": nome, "atualizado": _hoje()}
        secoes = {k: "" for k in CHAVES}
        secoes["fontes"] = (f"- {inicio} · notas · notas do patch {p.get('versao') or ''} (data/patch/notas/) · "
                            "preencher nos primeiros dias · [VERIFY]").replace("  ", " ")
        _escrever(s, meta, secoes)
    ligas["atual"] = {"nome": nome, "versao": str(p.get("versao") or "").strip() or None, "inicio": inicio,
                      "mecanica": s, "notas": str(p.get("notas") or "").strip() or None}
    _salvar_ligas(ligas)
    return lista()


def a_lista(p: dict) -> dict:
    return lista()


def a_ficha(p: dict) -> dict:
    s = str(p.get("slug") or "").strip()
    if not s:
        raise ValueError("falta o slug")
    return ficha(s)


ACTIONS = {"lista": a_lista, "ficha": a_ficha, "salvar": salvar, "criar": criar, "nota_salvar": nota_salvar,
           "nova_liga": nova_liga}


def handle(action: str, params: dict | None) -> dict:
    fn = ACTIONS.get(str(action or "").strip())
    if not fn:
        raise ValueError(f"ação desconhecida: {action!r}. Ações: {', '.join(ACTIONS)}")
    with _lock:
        return fn(params if isinstance(params, dict) else {})
