"""Brainstorm de build: o fluxo antes do laboratório e do juiz.

Etapa livre, que nunca reprova. Segue o fluxo do vídeo *A Complete & Methodical Process to Build Making in PoE 2*
(josiahyeet, 2026-12-06): núcleo (uma interação) -> keywords da skill -> vetores de escala por keyword -> validadas ->
árvore -> defesa por último -> outros (auras, mobilidade, qualidade de vida).

- `criar` lê a skill no mapa de economia (`src/economy.py`): as tags viram keywords, os recursos do léxico que o texto da
  skill toca também (Trail of Caltrops: thorns, maim, hit). Para cada keyword sugere vetores: supports com a tag e
  compatíveis por tipo com algum efeito da skill, e quem REPLICA, DESTRAVA, AMPLIFICA, LÊ ou PRODUZ o recurso (nós,
  ascendência, uniques, joias, augments, skills). Sugestão é pista do texto, não prova: todo vetor nasce `ideia`.
- `editar` muda estados, acrescenta ou tira keywords e vetores, preenche núcleo, árvore, defesa e outros.
- `testar` mede um vetor support no PoB (build mínima da família da skill, arma branca, inimigo normal do nível) e
  grava a medida no vetor; o estado continua com o autor.
- `promover` escreve as seções `## Vetores testados` e `## Defesa` da `ancora.md` (o que o juiz cobra), sem os `ideia`.

Arquivos em `builds-teste/<nome>/`: `brainstorm.json` (a fonte) e `brainstorm.html` (o fluxo, abre fora do Finder; o
mesmo desenho de `web/brainstorm.js`).
"""
from __future__ import annotations

import html as html_mod
import json
import re
import unicodedata
from datetime import date
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[2]
EXPORT_DIR = PROJECT / "builds-teste"
WEB = PROJECT / "web"
FILE = "brainstorm.json"
HTML = "brainstorm.html"
VERSION = 1

# Estados de um vetor. `ideia` só existe aqui (ainda não testado); os outros são os do juiz (`judge.ANCHOR_STATES`).
# `enchimento`: fica no link por outra razão que não o dano (cor para Gem Studded, efeito de ascendência) e entra na
# medição; `atrapalha`: quebra a interação (added fire na Oil Grenade) e sai do fluxo, como os descartados
# (josiahyeet, 2026-12-08: supports obrigatórios, flexíveis e de enchimento; lista de modificadores proibidos).
STATES = ("ideia", "pendente", "funciona", "enchimento", "atrapalha", "não funciona", "caro demais")
TESTED = ("pendente", "funciona", "enchimento", "atrapalha", "não funciona", "caro demais")
# Campos do núcleo. `dano`: de que é feito o dano e o que o lê, antes das keywords; `premissa`: a jogabilidade que a
# build promete (tap sem timing, 1 botão), que uma nota de patch pode quebrar sem tirar dano (josiahyeet, 2026-12-08).
CORE_TEXT = ("interacao", "por_que", "dano", "premissa")

# Tags que descrevem a gem, não o que a escala.
GENERIC_TAGS = {"dexterity", "strength", "intelligence", "grants_active_skill", "buff", "persistent", "trigger",
                "support", "meta", "duration", "gem", "lineage", "uncut", "unique"}
# Tag -> recurso do léxico quando o nome difere.
TAG_RESOURCE = {"critical": "critical hit", "chaining": "chain", "detonator": "detonate", "channelling": "channelling",
                "projectile": "projectile", "minion": "minion", "companion": "companion"}
# Recursos vizinhos que entram junto (o vídeo põe Multishot e Fork/Chain/Ricochet no balde "projétil").
RELATED = {"projectile": ("additional projectiles", "pierce", "fork", "chain"), "area": ("aftershock",),
           "minion": ("companion",), "companion": ("minion",), "hit": ("critical hit",)}
# Tags sem recurso no léxico: frase buscada no texto, só em linhas que escalam.
TAG_PHRASE = {"physical": "physical damage", "fire": "fire damage", "cold": "cold damage",
              "lightning": "lightning damage", "chaos": "chaos damage", "attack": "attack damage",
              "spell": "spell damage", "melee": "melee damage", "strike": "strike", "slam": "slam",
              "bow": "bow", "crossbow": "crossbow", "spear": "spear", "quarterstaff": "quarterstaff",
              "mace": "mace", "shield": "shield", "nova": "nova", "travel": "movement skill", "elemental": "elemental damage"}
SCALES = re.compile(r"\b(more|increased|additional|as extra|gain|penetrat|chance|level|per\b|for each|count as)", re.I)
# Recursos que quase toda skill toca ("on Hit", duração): viram ruído como keyword automática; o autor pode pôr.
GENERIC_RESOURCES = {"hit", "duration", "kill", "passive"}
VERB_ORDER = {"REPLICATES": 0, "UNLOCKS": 1, "AMPLIFIES": 2, "READS": 3, "CONVERTS": 4, "PRODUCES": 5}
# Quantos vetores sugerir por keyword, por grupo de tipo.
QUOTAS = {"SUPPORT": 4, "ARVORE": 2, "ASCENDENCIA": 2, "ITEM": 2, "SKILL": 1}
GROUP_OF = {"SUPPORT": "SUPPORT", "NOTABLE": "ARVORE", "KEYSTONE": "ARVORE", "ASCENDANCY_NODE": "ASCENDENCIA",
            "SKILL": "SKILL", "META": "SKILL"}
ITEM_KINDS = {"UNIQUE", "JEWEL_UNIQUE", "TIME_LOST", "TIMELESS", "RUNE", "SOUL_CORE", "IDOL", "AUGMENT", "MOD", "JEWEL_MOD"}
TEXT_MAX = 220
NL = chr(10)


def plain(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", str(text or "").casefold()) if unicodedata.category(c) != "Mn")


def state_of(raw) -> str:
    p = plain(raw).strip()
    for st in sorted(STATES, key=len, reverse=True):
        if plain(st) == p:
            return st
    raise ValueError(f"estado inválido: {raw!r}. Use um de: {', '.join(STATES)}")


def slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", plain(text)).strip("-")
    if not s:
        raise ValueError("nome vazio")
    return s[:60]


def folder_of(nome: str) -> Path:
    return EXPORT_DIR / slug(nome)


def _short(text: str) -> str:
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    return text if len(text) <= TEXT_MAX else text[:TEXT_MAX - 1] + "…"


def _group(kind: str) -> str | None:
    return "ITEM" if kind in ITEM_KINDS else GROUP_OF.get(kind)


# ---------- leitura da skill e sugestões ----------
def line_rank(text: str) -> int:
    """0 multiplica (more, as extra, additional, penetra), 1 increased, 2 o resto, 3 penalidade (reduced, less)."""
    low = str(text or "").casefold()
    if re.search(r"\b(reduced|less|lose|cannot)\b", low):
        return 3
    if re.search(r"\bmore\b|as extra|additional|penetrat|twice", low):
        return 0
    return 1 if "increased" in low else 2


def _record(eco, name: str) -> tuple[int, dict]:
    target = plain(name)
    for i, r in enumerate(eco.records):
        if r["kind"] in ("SKILL", "META") and plain(r["name"]) == target:
            return i, r
    near = [r["name"] for r in eco.records if r["kind"] in ("SKILL", "META") and target in plain(r["name"])][:6]
    raise ValueError(f'skill "{name}" não encontrada no catálogo' + (f"; parecidas: {', '.join(near)}" if near else ""))


def _resources(eco) -> set[str]:
    return {r for v in eco.status()["resources_by_category"].values() for r in v}


def _lexicon(eco) -> set[str]:
    """Recursos do mapa mais os do léxico que ainda não têm aresta (low life, low mana): condição ligada a eles liga a
    config assim que alguma peça os gerar."""
    from src.economy import TAG_RESOURCES
    return _resources(eco) | {v[0] for v in TAG_RESOURCES.values()}


def _resource_for(keyword: str, resources: set[str]) -> str | None:
    k = keyword.replace("_", " ").casefold()
    if k in TAG_RESOURCE:
        return TAG_RESOURCE[k]
    return k if k in resources else None


def keywords_of(eco, skill_index: int, extras=()) -> list[dict]:
    """Tags da skill (sem as genéricas), recursos do léxico que o texto dela toca e as keywords do autor."""
    resources = _resources(eco)
    record = eco.records[skill_index]
    out, seen = [], set()

    def add(name: str, origem: str):
        key = plain(name.replace("_", " "))
        if not key or key in seen:
            return
        seen.add(key)
        out.append({"nome": name.replace("_", " "), "origem": origem, "recurso": _resource_for(name, resources)})

    for tag in record.get("tags") or []:
        if tag.casefold() not in GENERIC_TAGS:
            add(tag, "tag")
    for e in eco.edges:
        if e["i"] == skill_index and e["verb"] != "AMBIGUOUS" and e["resource"] not in GENERIC_TAGS | GENERIC_RESOURCES:
            add(e["resource"], f"texto ({e['verb']})")
    # condições que o texto da skill exige (while on Low Life, against Ignited enemies): src/lab/conditions.py
    try:
        item = index(eco).items.get(record.get("id"))
    except Exception:  # noqa: BLE001 - sem índice (PoB ausente) as keywords seguem sem condições
        item = None
    for cond in (item or {}).get("condicoes") or []:
        add(cond, "condição")
    for extra in extras or ():
        if str(extra).strip():
            add(str(extra).strip(), "autor")
    return out


def _entities(ids) -> dict:
    """Entidades do catálogo por id (para a compatibilidade de support por tipos)."""
    from src import storage
    ids = list(ids)
    if not ids:
        return {}
    out = {}
    with storage.connect() as c:
        for start in range(0, len(ids), 500):
            chunk = ids[start:start + 500]
            q = "SELECT id, payload FROM entities WHERE id IN (%s)" % ",".join("?" * len(chunk))
            for row in c.execute(q, chunk):
                out[row["id"]] = json.loads(row["payload"])
    return out


def support_compat(skill_entity: dict | None, support_entity: dict | None) -> str:
    """type_match se algum efeito da skill aceita o support; incompatible se nenhum; unknown sem dados."""
    if not skill_entity or not support_entity:
        return "unknown"
    from src.catalog import compatibility
    statuses = {compatibility(skill_entity, support_entity, c["id"])["status"] for c in skill_entity.get("components") or []}
    if not statuses:
        return compatibility(skill_entity, support_entity)["status"]
    if "type_match" in statuses:
        return "type_match"
    return "incompatible" if statuses == {"incompatible"} else "unknown"


def suggest(eco, skill_index: int, keyword: dict, taken: set, quotas=None, compat_of=None) -> list[dict]:
    """Vetores candidatos de uma keyword, por grupo de tipo; `taken` evita repetir um registro em duas keywords."""
    quotas = dict(QUOTAS, **(quotas or {}))
    skill_name = eco.records[skill_index]["name"]
    cands: list[tuple[tuple, int, str, str]] = []  # (ordem, índice do registro, verbo, linha)
    tag = plain(keyword["nome"]).replace(" ", "_")

    # 1. supports com a tag (o "procurar a tag no poe2db" do vídeo)
    for i, r in enumerate(eco.records):
        tags = {plain(t) for t in r.get("tags") or []}
        if r["kind"] == "SUPPORT" and tag in tags:
            lines = sorted(r["lines"], key=lambda l: (0 if SCALES.search(l) else 1, line_rank(l), len(l)))
            line = lines[0] if lines else ""
            # lineage é degrau 4 (só na desbalanceada): entra depois dos comuns
            cands.append(((0, "lineage" in tags, line_rank(line) if SCALES.search(line) else 4, len(line)), i, "TAG", line))
    # 2. quem mexe no recurso (e nos vizinhos)
    res = keyword.get("recurso")
    names = [res, *RELATED.get(res or "", ())] if res else []
    for depth, rname in enumerate(names):
        for e in eco.edges:
            if e["resource"] != rname or e["verb"] not in VERB_ORDER:
                continue
            text = e.get("text") or ""
            cands.append(((1 + depth, line_rank(text), VERB_ORDER[e["verb"]], len(text)), e["i"], e["verb"], text))
    # 3. tags sem recurso: frase no texto, só linha que escala
    phrase = TAG_PHRASE.get(plain(keyword["nome"]))
    if not res and phrase:
        for i, r in enumerate(eco.records):
            for line in r["lines"]:
                low = line.casefold()
                if phrase in low and SCALES.search(line):
                    cands.append(((2, line_rank(line), len(line)), i, "TEXTO", line))
                    break

    cands.sort(key=lambda c: c[0])
    used = {g: 0 for g in quotas}
    out = []
    for _order, i, verb, line in cands:
        r = eco.records[i]
        g = _group(r["kind"])
        if g is None or r["name"] == skill_name or r["id"] in taken or used.get(g, 0) >= quotas.get(g, 0):
            continue
        compat = None
        if r["kind"] == "SUPPORT" and compat_of:
            compat = compat_of(r["id"])
            if compat == "incompatible":
                continue
        taken.add(r["id"])
        used[g] += 1
        degrau = r.get("degrau") or (4 if "lineage" in (r.get("tags") or []) else None)
        out.append({"keyword": keyword["nome"], "nome": r["name"], "tipo": r["kind"], "registro": r["id"],
                    "ascendencia": r.get("ascendancy") or None, "texto": _short(line), "via": verb,
                    "degrau": degrau, "compat": compat, "fonte": "mapa", "estado": "ideia",
                    "motivo": "", "medida": ""})
    return out


# ---------- estado em disco ----------
def _empty(nome: str) -> dict:
    today = date.today().isoformat()
    return {"versao": VERSION, "nome": slug(nome), "criado": today, "atualizado": today,
            "nucleo": {"interacao": "", "skills": [], "pecas": [], "por_que": "", "dano": "", "premissa": ""},
            "keywords": [], "vetores": [], "arvore": {"regioes": [], "notas": ""},
            "defesa": {"estrutura": "", "porque": ""}, "outros": [], "notas": [], "testes": []}


def load(nome: str) -> dict:
    path = folder_of(nome) / FILE
    if not path.exists():
        # quadro que veio pelo git (quadros/<nome>.json, de outro PC): importa para builds-teste na primeira abertura
        src = _quadros_dir() / f"{slug(nome)}.json"
        if src.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(src.read_text(encoding="utf-8"), encoding="utf-8")
            board = _quadros_dir() / f"{slug(nome)}.html"
            if board.exists():
                (path.parent / HTML).write_text(board.read_text(encoding="utf-8"), encoding="utf-8")
        else:
            raise ValueError(f"sem brainstorm em {path.parent.name}: crie com op 'criar'")
    state = json.loads(path.read_text(encoding="utf-8"))
    for key in CORE_TEXT:  # quadros de antes de 2026-12-08 não têm dano nem premissa
        state.setdefault("nucleo", {}).setdefault(key, "")
    return state


def _next_id(state: dict) -> str:
    n = max([int(v["id"][1:]) for v in state["vetores"] if re.fullmatch(r"v\d+", v.get("id", ""))] or [0])
    return f"v{n + 1}"


def save(state: dict) -> dict:
    state["atualizado"] = date.today().isoformat()
    folder = folder_of(state["nome"])
    folder.mkdir(parents=True, exist_ok=True)
    (folder / FILE).write_text(json.dumps(state, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    html = render_html(state)
    (folder / HTML).write_text(html, encoding="utf-8")
    mirror_board(state["nome"], html)
    return state


# Pasta rastreada no git com uma cópia de cada quadro (brainstorm.html) e um índice: para abrir no Deck ou em outro PC
# depois de um pull, sem o Finder rodando. `builds-teste/` continua sendo a fonte (brainstorm.json fica lá).
def _quadros_dir() -> Path:
    return EXPORT_DIR.parent / "quadros"  # ao lado de builds-teste (nos testes, ao lado da pasta temporária)


def mirror_board(nome: str, html: str | None = None) -> Path:
    QUADROS_DIR = _quadros_dir()
    QUADROS_DIR.mkdir(parents=True, exist_ok=True)
    if html is None:
        html = (folder_of(nome) / HTML).read_text(encoding="utf-8")
    dest = QUADROS_DIR / f"{slug(nome)}.html"
    dest.write_text(html, encoding="utf-8")
    src_json = folder_of(nome) / FILE
    if src_json.exists():  # o estado também vai: outro PC abre o quadro no Finder dele (load importa)
        (QUADROS_DIR / f"{slug(nome)}.json").write_text(src_json.read_text(encoding="utf-8"), encoding="utf-8")
    write_boards_index()
    return dest


def write_boards_index() -> Path:
    QUADROS_DIR = _quadros_dir()
    QUADROS_DIR.mkdir(parents=True, exist_ok=True)
    rows = list_all()
    for r in rows:
        for name in (HTML, FILE):
            src = folder_of(r["nome"]) / name
            dest = QUADROS_DIR / f"{slug(r['nome'])}{Path(name).suffix}"
            if src.exists() and (not dest.exists() or dest.stat().st_mtime < src.stat().st_mtime):
                dest.write_text(src.read_text(encoding="utf-8"), encoding="utf-8")
    rows.sort(key=lambda r: (r.get("atualizado") or ""), reverse=True)
    items = "".join(
        f'<li><a href="{html_mod.escape(slug(r["nome"]))}.html"><strong>{html_mod.escape(r["nome"])}</strong></a>'
        f'<span class="m"> · {html_mod.escape(", ".join(r["skills"]))} · {r["vetores"]} vetores · {r["validadas"]} keyword(s) validada(s)'
        f' · {html_mod.escape(r.get("atualizado") or "")}</span>'
        f'{("<p>" + html_mod.escape(_short(r["interacao"])) + "</p>") if r.get("interacao") else ""}</li>'
        for r in rows)
    page = ("<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            "<title>Quadros de brainstorm</title><style>:root{color-scheme:dark}body{background:#0c1016;color:#e8edf4;font:15px/1.5 system-ui,sans-serif;"
            "margin:0;padding:24px;max-width:900px}h1{color:#e1b867;font-size:22px}ul{list-style:none;padding:0}li{border:1px solid #293647;"
            "border-radius:10px;padding:12px 14px;margin:10px 0;background:#121923}a{color:#79b7fb;text-decoration:none}.m{color:#9aaac0;font-size:13px}"
            "p{margin:6px 0 0;color:#bac4d2;font-size:13px}.n{color:#9aaac0;font-size:12px}</style></head><body>"
            f"<h1>Quadros de brainstorm</h1><p class=\"n\">Cópia só de leitura de cada <code>builds-teste/&lt;nome&gt;/brainstorm.html</code>, "
            "gerada a cada save do Finder. Abre sem servidor. Tags e relações são pistas do texto do jogo; só o número do PoB confirma.</p>"
            f"<ul>{items}</ul></body></html>")
    out = QUADROS_DIR / "index.html"
    out.write_text(page, encoding="utf-8")
    return out


def validated(state: dict) -> list[dict]:
    """Keywords validadas: as que têm ao menos um vetor que funciona (passo 3 do vídeo)."""
    out = []
    for k in state["keywords"]:
        vs = [v for v in state["vetores"] if v["keyword"] == k["nome"]]
        ok = [v["nome"] for v in vs if v["estado"] == "funciona"]
        if ok:
            out.append({"keyword": k["nome"], "funciona": ok})
    return out


def summary(state: dict, full: bool = False) -> dict:
    counts = {st: 0 for st in STATES}
    for v in state["vetores"]:
        counts[v["estado"]] = counts.get(v["estado"], 0) + 1
    folder = folder_of(state["nome"])
    out = {"nome": state["nome"], "pasta": str(folder), "html": str(folder / HTML), "nucleo": state["nucleo"],
           "keywords": [k["nome"] for k in state["keywords"]], "estados": counts, "validadas": validated(state),
           "defesa": state["defesa"], "arvore": state["arvore"], "outros": state["outros"],
           "aviso": "Vetores do mapa são pistas do texto do jogo, não prova de sinergia; o estado é do autor ou de um teste."}
    if full:
        out["vetores"] = state["vetores"]
        out["notas"] = state["notas"]
        out["testes"] = state.get("testes", [])
    else:
        out["vetores"] = [{k: v[k] for k in ("id", "keyword", "nome", "tipo", "estado") if k in v}
                          | ({"motivo": v["motivo"]} if v.get("motivo") else {}) for v in state["vetores"]]
    return out


# ---------- operações ----------
def create(eco, nome: str, skill: str, interacao: str = "", keywords=(), pecas=(), por_que: str = "",
           refazer: bool = False, quotas=None, sugerir: bool = False, dano: str = "", premissa: str = "") -> dict:
    """Núcleo e keywords da skill. Com `sugerir`, pré-preenche vetores `ideia` do mapa; sem, as opções ficam no
    explorador (`options`) para o autor escolher uma a uma."""
    path = folder_of(nome) / FILE
    if path.exists() and not refazer:
        raise ValueError(f"{path.parent.name} já tem brainstorm: use 'editar', ou 'criar' com refazer:true (apaga os estados)")
    si, record = _record(eco, skill)
    state = _empty(nome)
    state["nucleo"] = {"interacao": interacao, "skills": [record["name"]], "pecas": [p for p in pecas if str(p).strip()],
                       "por_que": por_que, "dano": dano, "premissa": premissa}
    state["keywords"] = keywords_of(eco, si, keywords)
    if not sugerir:
        return save(state)
    ents = _entities([record["id"]] + [r["id"] for r in eco.records if r["kind"] == "SUPPORT"])
    compat_of = lambda sid: support_compat(ents.get(record["id"]), ents.get(sid))
    taken: set = set()
    for k in state["keywords"]:
        for v in suggest(eco, si, k, taken, quotas, compat_of):
            v["id"] = _next_id(state)
            state["vetores"].append(v)
    return save(state)


def edit(eco, nome: str, ops: list) -> dict:
    state = load(nome)
    if not isinstance(ops, list) or not ops:
        raise ValueError("ops: lista de operações ({op:'estado'|'vetor'|'remover'|'keyword'|'nucleo'|'arvore'|'defesa'|'outros'|'nota', ...})")
    log = []
    for op in ops:
        kind = str(op.get("op") or "").strip()
        if kind == "estado":
            v = _vector(state, op.get("id"))
            v["estado"] = state_of(op.get("estado"))
            for key in ("motivo", "medida"):
                if key in op:
                    v[key] = str(op[key] or "")
            log.append(f"{v['id']} {v['nome']}: {v['estado']}")
        elif kind == "vetor":
            kw = str(op.get("keyword") or "").strip()
            if kw and not any(plain(k["nome"]) == plain(kw) for k in state["keywords"]) and op.get("criar_keyword"):
                # escolha feita no explorador: a keyword entra junto, com a origem na cadeia ("via Multishot II")
                kw = kw.lower()  # keywords em minúsculas, como as tags da skill
                state["keywords"].append({"nome": kw, "origem": str(op.get("origem") or "explorador"),
                                          "recurso": _resource_for(kw, _resources(eco))})
                log.append(f"keyword {kw}")
            match = next((k["nome"] for k in state["keywords"] if plain(k["nome"]) == plain(kw)), None)
            if not match:
                raise ValueError(f"keyword {kw!r} não existe; acrescente com op 'keyword' ou mande criar_keyword:true")
            kw = match
            item = index(eco).items.get(str(op.get("registro") or "")) if op.get("registro") else None
            if op.get("registro") and not item:
                raise ValueError(f"registro {op.get('registro')!r} não está no catálogo nem no mapa")
            name = item["nome"] if item else str(op.get("nome") or "").strip()
            if not name:
                raise ValueError("vetor sem nome")
            if any(v["keyword"] == kw and (v.get("registro") and item and v["registro"] == item["id"] or v["nome"] == name)
                   for v in state["vetores"]):
                raise ValueError(f"{name} já está em {kw}")
            line = op.get("texto") or (index(eco).line_for(item, _concept(kw), None) if item else "")
            v = {"id": _next_id(state), "keyword": kw, "nome": name, "tipo": item["tipo"] if item else str(op.get("tipo") or "AUTOR"),
                 "registro": item["id"] if item else None, "ascendencia": item.get("ascendencia") if item else None,
                 "texto": _short(line), "via": "EXPLORADOR" if item else "AUTOR",
                 "degrau": item.get("degrau") if item else op.get("degrau"), "compat": op.get("compat"),
                 "tags": item["tags"] if item else [], "fonte": item["fonte"] if item else "autor",
                 "estado": state_of(op.get("estado") or "ideia"), "motivo": str(op.get("motivo") or ""),
                 "medida": str(op.get("medida") or "")}
            state["vetores"].append(v)
            log.append(f"{v['id']} {v['nome']} em {kw}")
        elif kind == "remover":
            v = _vector(state, op.get("id"))
            state["vetores"].remove(v)
            log.append(f"{v['id']} removido")
        elif kind == "keyword":
            name = str(op.get("nome") or "").strip()
            if not name:
                raise ValueError("keyword sem nome")
            if any(plain(k["nome"]) == plain(name) for k in state["keywords"]):
                raise ValueError(f"keyword {name!r} já existe")
            name = name.lower()
            k = {"nome": name, "origem": str(op.get("origem") or "autor"),
                 "recurso": op.get("recurso") or _resource_for(name, _resources(eco))}
            state["keywords"].append(k)
            added = 0
            if op.get("sugerir", False) and state["nucleo"]["skills"]:
                si, record = _record(eco, state["nucleo"]["skills"][0])
                taken = {v["registro"] for v in state["vetores"] if v.get("registro")}
                ents = _entities([record["id"]] + [r["id"] for r in eco.records if r["kind"] == "SUPPORT"])
                for v in suggest(eco, si, k, taken, None, lambda sid: support_compat(ents.get(record["id"]), ents.get(sid))):
                    v["id"] = _next_id(state)
                    state["vetores"].append(v)
                    added += 1
            log.append(f"keyword {name} (+{added} sugestões)")
        elif kind == "remover_keyword":
            name = next((k["nome"] for k in state["keywords"] if plain(k["nome"]) == plain(op.get("nome") or "")), "")
            if not name:
                raise ValueError(f"keyword {op.get('nome')!r} não existe")
            state["keywords"] = [k for k in state["keywords"] if k["nome"] != name]
            state["vetores"] = [v for v in state["vetores"] if v["keyword"] != name]
            log.append(f"keyword {name} removida com os vetores")
        elif kind == "nucleo":
            for key in CORE_TEXT:
                if key in op:
                    state["nucleo"][key] = str(op[key] or "")
            for key in ("skills", "pecas"):
                if key in op:
                    state["nucleo"][key] = [str(x).strip() for x in op[key] or [] if str(x).strip()]
            log.append("núcleo")
        elif kind == "arvore":
            if "regioes" in op:
                state["arvore"]["regioes"] = [str(x).strip() for x in op["regioes"] or [] if str(x).strip()]
            if "notas" in op:
                state["arvore"]["notas"] = str(op["notas"] or "")
            log.append("árvore")
        elif kind == "defesa":
            for key in ("estrutura", "porque"):
                if key in op:
                    state["defesa"][key] = str(op[key] or "")
            log.append("defesa")
        elif kind == "outros":
            state["outros"] = [str(x).strip() for x in op.get("itens") or [] if str(x).strip()]
            log.append("outros")
        elif kind == "nota":
            if str(op.get("texto") or "").strip():
                state["notas"].append({"data": date.today().isoformat(), "texto": str(op["texto"]).strip()})
            log.append("nota")
        else:
            raise ValueError(f"op desconhecida: {kind!r}")
    save(state)
    return {**summary(state), "feito": log}


def _vector(state: dict, vid) -> dict:
    v = next((v for v in state["vetores"] if v.get("id") == str(vid or "").strip()), None)
    if not v:
        raise ValueError(f"vetor {vid!r} não existe")
    return v


MAX_ACTIVES = 3  # skills concedidas por uma gema (Trail of Caltrops: a aura e os Caltrops que dão o hit)


def _variants(lab, group: int, config: dict, fields, actives=None, max_parts: int = 4) -> list:
    """Stats de cada skill ativa da gema e de cada parte dela: [((ativa, parte), stats)]."""
    from src.lab import bench
    out, last = [], None
    clean = lab.export_xml()  # skill_parts deixa o conjunto de stats preso na 1ª skill; cada ativa parte do XML limpo
    for act in actives or range(1, MAX_ACTIVES + 1):
        try:
            lab.load_xml(clean, "lab")
            lab.select(group, active=act)
            rows = bench.skill_parts(lab, lab.export_xml(), config, fields, max_parts=max_parts)
        except Exception:
            break
        sig = [round(r.get("AverageDamage") or 0, 2) for r in rows]
        if not rows or (actives is None and sig == last):
            break  # passou da última skill ativa: o PoB repete a anterior
        last = sig
        out += [((act, i), r) for i, r in enumerate(rows)]
    return out


def _best(variants):
    return max(variants, key=lambda v: (v[1].get("CombinedDPS") or 0, v[1].get("AverageDamage") or 0))[0] if variants else None


def _active_name(skill: str, act: int) -> str:
    try:
        found = _catalog().exact_name(skill, {"SKILL", "META"})
        comps = (found[0].get("components") or []) if found else []
        return (comps[act - 1].get("name") or skill) if len(comps) >= act else skill
    except Exception:
        return skill


def _pick_run(lab, group, config, fields, pick):
    """Na primeira chamada escolhe a melhor (skill ativa, parte); nas outras mede a mesma."""
    if pick["k"]:  # skill e parte já escolhidas: mede só até a parte certa
        variants = _variants(lab, group, config, fields, [pick["k"][0]], max_parts=pick["k"][1] + 1)
    else:
        variants = _variants(lab, group, config, fields)
    if pick["k"] is None:
        pick["k"] = _best(variants)
        return dict(variants).get(pick["k"], {})
    rows = [r for _k, r in variants]
    return rows[min(pick["k"][1], len(rows) - 1)] if rows else {}


def measure_support(lab, family: str, cls: str, weapon: str | None, skill: str, support: str, level: int,
                    support_level: int = 1) -> dict:
    """Melhor parte da skill sem e com o support, build mínima; devolve os números e as condições."""
    from src.lab import bench
    fields = ["CombinedDPS", "CombinedAvg", "TotalDPS", "AverageDamage", "TotalDot", "PoisonDPS", "BleedDPS", "IgniteDPS",
              "Speed"]
    config = bench.enemy_config(level)

    pick = {"k": None}

    def best(gems):
        lab.new_build(cls, level, weapon=weapon)
        return _pick_run(lab, lab.group(gems), config, fields, pick)

    from src.lab.engine import gem_level
    glevel = gem_level(level)
    with_sup = best([(skill, glevel, 0), (support, support_level, 0)])  # skill e parte saem da versão com o support
    base = best([(skill, glevel, 0)])

    def gain(key):
        a, b = base.get(key) or 0, with_sup.get(key) or 0
        return round((b / a - 1) * 100, 1) if a else None

    metric = "CombinedAvg" if not (with_sup.get("Speed") or 0) else "CombinedDPS"  # sem velocidade: média por uso
    if not (base.get(metric) or with_sup.get(metric)):
        metric = "AverageDamage"
    return {"skill": skill, "support": support, "metrica": metric, "sem": round(base.get(metric) or 0, 1),
            "com": round(with_sup.get(metric) or 0, 1), "ganho_pct": gain(metric),
            "ailments": {k: [round(base.get(k) or 0, 1), round(with_sup.get(k) or 0, 1)] for k in ("PoisonDPS", "BleedDPS", "IgniteDPS")
                         if (base.get(k) or with_sup.get(k))},
            "condicoes": f"PoB, {cls} L{level}, arma branca {weapon or 'nenhuma'}, gem L{glevel} q0, support L{support_level}, "
                         f"sem árvore, gear nem outros supports, inimigo normal do nível; medido em {_active_name(skill, (pick['k'] or (1, 0))[0])}",
            "aviso": "0 ou ganho nulo pode ser mecânica que o PoB não modela: conferir o texto antes de marcar 'não funciona'."}


def record_test(nome: str, vid: str, result: dict) -> dict:
    state = load(nome)
    v = _vector(state, vid)
    g = result.get("ganho_pct")
    v["medida"] = (f"PoB: {result['metrica']} {result['sem']} -> {result['com']}"
                   + (f" ({g:+.1f}%)" if g is not None else "") + f"; {result['condicoes']}")
    state.setdefault("testes", []).append({"data": date.today().isoformat(), "vetor": vid, **result})
    save(state)
    return {"vetor": v, "resultado": result}


def promote(nome: str, trilha: str | None = None) -> dict:
    """Escreve `## Vetores testados` e `## Defesa` na ancora.md da pasta (e no ancora-modelo.md, se existir)."""
    state = load(nome)
    folder = folder_of(state["nome"])
    vectors = [v for v in state["vetores"] if v["estado"] in TESTED]
    lines = ["Estados: funciona | enchimento | atrapalha | não funciona | caro demais | pendente. Gerado do brainstorm.json "
             f"({date.today().isoformat()}); vetores ainda em 'ideia' ficam fora."]
    for v in vectors:
        tail = "; ".join(x for x in (v.get("motivo"), v.get("medida")) if x)
        lines.append(f"- {v['nome']} ({v['keyword']}): {v['estado']}" + (f". {tail}" if tail else ""))
    sections = {"Vetores testados": "\n".join(lines)}
    d = state["defesa"]
    if d.get("estrutura"):
        porque = d.get("porque", "").strip()
        sections["Defesa"] = d["estrutura"].strip().rstrip(".") + (f", porque {porque}" if porque and not re.match(r"(?i)porque|pois", porque) else (f", {porque}" if porque else "")) + "."
    n = state["nucleo"]
    premise = [f"- {label}: {n[key].strip()}" for key, label in (("dano", "Dano"), ("premissa", "Jogabilidade"))
               if str(n.get(key) or "").strip()]
    if premise:
        sections["Premissa"] = NL.join(premise)
    targets = [folder / "ancora.md"] + ([folder / "ancora-modelo.md"] if (folder / "ancora-modelo.md").exists() else [])
    written = []
    for path in targets:
        text = path.read_text(encoding="utf-8") if path.exists() else _anchor_skeleton(state, trilha)
        for title, body in sections.items():
            text = _replace_section(text, title, body)
        path.write_text(text.rstrip("\n") + "\n", encoding="utf-8")
        written.append(path.name)
    warn = []
    if len(vectors) < 2:
        warn.append(f"só {len(vectors)} vetor(es) fora de 'ideia': o juiz pede ao menos 2")
    if "Defesa" not in sections:
        warn.append("defesa vazia no brainstorm: a ancora.md ficou sem a seção Defesa")
    if "Premissa" not in sections:
        warn.append("núcleo sem dano nem premissa: a ancora.md ficou sem a seção Premissa (o juiz só avisa)")
    return {"pasta": str(folder), "arquivos": written, "vetores": len(vectors), "avisos": warn}


def _anchor_skeleton(state: dict, trilha: str | None) -> str:
    n = state["nucleo"]
    skills = ", ".join(n["skills"]) or "?"
    head = f"# Âncora: {skills} ({date.today().isoformat()})\n\n"
    if trilha:
        head += f"Trilha: {trilha}\n\n"
    return (head + f"## Skill\n{skills}" + (f"; peças: {', '.join(n['pecas'])}" if n["pecas"] else "") + "\n\n"
            f"## Por que\n{n.get('interacao') or ''}\n{n.get('por_que') or ''}\n\n"
            "## Alternativas\n\n## Evidência\nbrainstorm.json desta pasta (fluxo em brainstorm.html).\n")


def _replace_section(text: str, title: str, body: str) -> str:
    rx = re.compile(r"^##\s*" + re.escape(title) + r"[^\n]*\n.*?(?=^#{1,2}\s|\Z)", re.M | re.S | re.I)
    block = f"## {title}\n{body}\n\n"
    return rx.sub(lambda _m: block, text, count=1) if rx.search(text) else text.rstrip("\n") + "\n\n" + block


def list_all() -> list[dict]:
    out, seen = [], set()
    local = sorted(EXPORT_DIR.glob(f"*/{FILE}"))
    # quadros que vieram pelo git e ainda não foram abertos aqui (quadros/<nome>.json): entram como "do git"
    remote = [p for p in sorted(_quadros_dir().glob("*.json")) if not (EXPORT_DIR / p.stem / FILE).exists()]
    for path in local + remote:
        try:
            s = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        nome = s.get("nome") or (path.parent.name if path in local else path.stem)
        if slug(nome) in seen:
            continue
        seen.add(slug(nome))
        out.append({"nome": nome, "skills": s.get("nucleo", {}).get("skills", []),
                    "interacao": s.get("nucleo", {}).get("interacao", ""), "atualizado": s.get("atualizado"),
                    "vetores": len(s.get("vetores") or []), "validadas": len(validated(s)) if s.get("keywords") else 0,
                    "tem_etapas": any(path.parent.glob("L*.xml")) if path in local else False,
                    "origem": "local" if path in local else "git"})
    return out


# ---------- HTML do fluxo ----------
def render_html(state: dict) -> str:
    """Página única, sem rede: o mesmo desenho de web/brainstorm.js, só leitura."""
    css = (WEB / "style.css").read_text(encoding="utf-8").split("\n", 1)[0]  # tokens (:root)
    bs_css = (WEB / "brainstorm.css").read_text(encoding="utf-8")
    js = (WEB / "brainstorm.js").read_text(encoding="utf-8")
    data = json.dumps(state, ensure_ascii=False).replace("</", "<\\/")
    title = ", ".join(state["nucleo"].get("skills") or []) or state["nome"]
    esc = lambda s: str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return ("<!doctype html>\n<html lang=\"pt-BR\"><head><meta charset=\"utf-8\">"
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            f"<title>Brainstorm · {esc(title)}</title><style>{css}\n{bs_css}\nbody{{padding:24px 30px}}</style></head>"
            "<body><div id=\"bsRoot\"></div>"
            f"<script id=\"bsData\" type=\"application/json\">{data}</script>"
            f"<script>{js}\nBrainstorm.render(document.getElementById('bsRoot'), JSON.parse(document.getElementById('bsData').textContent), {{editable:false}});</script>"
            "</body></html>\n")


# ---------- explorador em cadeia: opções por conceito, com todas as tags e a semântica ----------
# A base é a do Finder desde o começo: cada entidade do catálogo (src/catalog.py) tem tags, tipos de gem e ligações
# semânticas por conceito (PRODUCES, AMPLIFIES, CONSUMES, REQUIRES, MENTIONS, ...). Uniques, joias e augments vêm do
# mapa de economia (dados do PoB) com os recursos que o texto deles toca. O índice junta os dois por conceito
# (`src.importer.concept`: "additional projectiles" -> ADDITIONALPROJECTILES), e qualquer tag, tipo ou relação de uma
# opção é um clique para o próximo passo.
_catalog_provider = None
_index_cache: dict = {}
GROUPS = {"SUPPORT": "Supports", "SKILL": "Skills", "ARVORE": "Árvore", "ASCENDENCIA": "Ascendência", "ITEM": "Itens e joias",
          "NOTAS": "Regras das notas"}
CATALOG_GROUP = {"SUPPORT": "SUPPORT", "SKILL": "SKILL", "META": "SKILL", "NOTABLE": "ARVORE", "KEYSTONE": "ARVORE",
                 "PASSIVE": "ARVORE", "ASCENDANCY_NODE": "ASCENDENCIA"}
KIND_ORDER = {"SUPPORT": 0, "KEYSTONE": 1, "NOTABLE": 2, "ASCENDANCY_NODE": 3, "UNIQUE": 4, "JEWEL_UNIQUE": 5, "TIME_LOST": 6,
              "TIMELESS": 7, "RUNE": 8, "SOUL_CORE": 9, "IDOL": 10, "AUGMENT": 11, "MOD": 12, "JEWEL_MOD": 13,
              "SKILL": 14, "META": 15, "PASSIVE": 16}
REL_RANK = {"REPLICATES": 0, "UNLOCKS": 0, "AMPLIFIES": 0, "PRODUCES": 1, "GENERATES": 1, "CREATES": 1, "ENABLES": 1,
            "CONVERTS": 1, "READS": 2, "CONSUMES": 2, "REQUIRES": 2, "MODIFIES": 2, "REDUCES": 3, "LIMITS": 3,
            "PREVENTS": 3, "PREVENTS_CONSUMPTION": 3}
SHOWN_RELATIONS = {"PRODUCES", "ENABLES", "GENERATES", "CREATES", "CONSUMES", "REQUIRES", "AMPLIFIES", "REDUCES",
                   "MODIFIES", "PREVENTS", "PREVENTS_CONSUMPTION"}


def set_catalog_provider(fn):
    """O app registra a instância viva do catálogo (a mesma que a busca do Finder usa)."""
    global _catalog_provider
    _catalog_provider = fn


def _catalog():
    if _catalog_provider:
        return _catalog_provider()
    from src.catalog import Catalog
    key = "catalog"
    if key not in _index_cache:
        _index_cache[key] = Catalog()
    return _index_cache[key]


def _concept(x) -> str:
    from src.importer import concept
    return concept(str(x).replace("_", " ")) or ""


def _label(x) -> str:
    return re.sub(r"\s+", " ", str(x).replace("_", " ")).strip()


class Index:
    """Opções por conceito sobre o catálogo e o mapa de economia."""

    def __init__(self, catalog, eco):
        self.catalog, self.eco = catalog, eco
        self.items: dict[str, dict] = {}
        self.by_concept: dict[str, set] = {}
        self.labels: dict[str, str] = {}
        eco_edges: dict[int, list] = {}
        for e in eco.edges:
            eco_edges.setdefault(e["i"], []).append(e)
        eco_by_id = {r["id"]: i for i, r in enumerate(eco.records)}
        seen_passive: dict[tuple, str] = {}
        icons = gem_icons()
        for e in catalog.ordered:
            group = CATALOG_GROUP.get(e["kind"])
            if not group or not e.get("selectable", True) or e.get("availability") not in (None, "", "released", "not_verified"):
                continue
            if "DNT" in e.get("name", ""):
                continue
            texts = [plain_markup(t.get("text") or "") for t in e.get("texts") or []]
            for c in e.get("components") or []:
                texts += [plain_markup(t.get("text") or "") for t in c.get("texts") or []]
            # texto por nível da gem só muda o número: fica a última versão (nível mais alto), como no mapa de economia
            by_shape: dict[str, str] = {}
            for t in (t.strip() for t in texts):
                if t:
                    by_shape[re.sub(r"\d+(?:\.\d+)?", "#", t)] = t
            texts = list(by_shape.values())
            if e["kind"] == "PASSIVE":
                # milhares de nós pequenos iguais: um item por (nome, texto), com a contagem
                key = (e["name"], tuple(texts[:2]))
                if key in seen_passive:
                    self.items[seen_passive[key]]["copias"] += 1
                    continue
                seen_passive[key] = e["id"]
            rels, mentions, rules = [], [], []
            for l in e.get("links") or []:
                if not l.get("concept"):
                    continue
                if l["relation"] in ("ALLOWS_TYPE_OPERAND", "EXCLUDES_TYPE_OPERAND"):
                    # regra de tipos do support: em quais skills ele entra (a mesma da compatibilidade)
                    rules.append({"rel": "ACEITA" if l["relation"].startswith("ALLOWS") else "EXCLUI",
                                  "conceito": l["concept"], "label": _label(l.get("label") or l["concept"])})
                elif l["relation"] in SHOWN_RELATIONS:
                    rels.append({"rel": l["relation"], "conceito": l["concept"], "label": _label(l.get("label") or l["concept"]),
                                 "condicao": l.get("condition") or ""})
                elif l["relation"] == "MENTIONS":
                    mentions.append({"conceito": l["concept"], "label": _label(l.get("label") or l["concept"])})
            types = sorted({_label(t) for c in e.get("components") or [] for t in (c.get("types") or []) if isinstance(t, str)})
            i = eco_by_id.get(e["id"])
            mapa = [{"verbo": x["verb"], "recurso": x["resource"], "conceito": _concept(x["resource"]), "texto": x.get("text", "")}
                    for x in eco_edges.get(i, []) if x["verb"] != "AMBIGUOUS"] if i is not None else []
            fonte, camada = "catálogo RePoE", None
            if i is not None and eco.records[i].get("camada"):
                # camada de notas de patch (src/patch_layer): as linhas novas entram no texto, marcadas como hipótese
                camada = eco.records[i]["camada"]
                texts = texts + [t for t in camada.get("linhas_novas") or [] if t not in texts]
                fonte = f"catálogo RePoE + notas {camada['versao']} (hipótese)"
            self._add({"id": e["id"], "nome": e["name"], "tipo": e["kind"], "grupo": group, "camada": camada,
                       "ascendencia": e.get("ascendancy") or None, "atributo": e.get("attribute") or "",
                       "tags": list(e.get("tags") or []), "tipos": types, "regras": _dedup(rules, ("rel", "conceito")),
                       "relacoes": _dedup(rels, ("rel", "conceito")),
                       "mencoes": [{k: v for k, v in m.items() if k != "_k"} for m in
                                   _dedup([dict(m, _k=m["label"].casefold().rstrip("s")) for m in mentions], ("_k",))],
                       "mapa": _dedup(mapa, ("verbo", "conceito")),
                       "textos": texts, "degrau": 4 if "lineage" in (e.get("tags") or []) else None, "copias": 1,
                       "fonte": fonte, "icone": icons.get(e.get("source_id") or "", "")})
        for i, r in enumerate(eco.records):
            camada = r.get("camada") if str(r["id"]).startswith("patch:") else None
            if r["kind"] not in ITEM_KINDS and not camada:
                continue
            mapa = [{"verbo": x["verb"], "recurso": x["resource"], "conceito": _concept(x["resource"]), "texto": x.get("text", "")}
                    for x in eco_edges.get(i, []) if x["verb"] != "AMBIGUOUS"]
            if camada:
                # peça que só existe no texto das notas (keystone novo, nó de ascendência nova, regra do jogo): hipótese
                grupo = "ITEM" if r["kind"] in ITEM_KINDS else CATALOG_GROUP.get(r["kind"], "NOTAS")
                fonte = f"notas {camada['versao']} (hipótese)"
                if camada.get("sem_correspondencia"):
                    fonte += ", peça não encontrada no catálogo instalado"
                self._add({"id": r["id"], "nome": r["name"], "tipo": r["kind"], "grupo": grupo, "ascendencia": r.get("ascendancy") or None,
                           "atributo": r.get("owner") or "", "tags": list(r.get("tags") or []), "tipos": [], "regras": [], "relacoes": [],
                           "mencoes": [], "mapa": _dedup(mapa, ("verbo", "conceito")), "textos": list(r["lines"]),
                           "degrau": r.get("degrau"), "copias": 1, "fonte": fonte, "camada": camada})
                continue
            fonte = "dados do PoB"
            if r.get("camada"):
                fonte += f" + notas {r['camada']['versao']} (hipótese)"
            self._add({"id": r["id"], "nome": r["name"], "tipo": r["kind"], "grupo": "ITEM", "ascendencia": None,
                       "atributo": r.get("owner") or "", "tags": list(r.get("tags") or []), "tipos": [], "regras": [], "relacoes": [],
                       "mencoes": [], "mapa": _dedup(mapa, ("verbo", "conceito")), "textos": list(r["lines"]),
                       "degrau": r.get("degrau"), "copias": 1, "fonte": fonte, "raio": r.get("radius"),
                       "nota": r.get("note"), "base": r.get("owner"), "camada": r.get("camada")})
        self._conditions()

    def _conditions(self):
        """Condições do jogo (src/lab/conditions.py): cada uma vira um conceito do explorador e um chip da peça."""
        from src.lab import conditions
        try:
            self.condicoes = conditions.build(self.items, _lexicon(self.eco))
        except (FileNotFoundError, OSError):
            self.condicoes = {"pob": [], "texto": [], "sem_texto": [], "por_item": {}}
        for row in self.condicoes["pob"] + self.condicoes["texto"]:
            key = _concept(row["nome"])
            if not key:
                continue
            row["conceito"] = key
            self.by_concept.setdefault(key, set()).update(row["ids"])
            self.labels.setdefault(key, row["nome"])
            for iid in row["ids"]:
                self.items[iid]["_conceitos"].add(key)
        for iid, names in self.condicoes["por_item"].items():
            self.items[iid]["condicoes"] = names

    def _add(self, item: dict):
        self.items[item["id"]] = item
        keys = {}
        for t in item["tags"]:
            keys[_concept(t)] = _label(t)
        for t in item["tipos"]:
            keys.setdefault(_concept(t), t)
        for r in item["relacoes"] + item["mencoes"] + [x for x in item["regras"] if x["rel"] == "ACEITA"]:
            keys.setdefault(r["conceito"], r["label"])
        for m in item["mapa"]:
            keys.setdefault(m["conceito"], m["recurso"])
        item["_conceitos"] = set(k for k in keys if k)
        item["_busca"] = plain(" ".join([item["nome"], *item["textos"], *item["tags"], *keys.values()]))
        for k, label in keys.items():
            if k:
                self.by_concept.setdefault(k, set()).add(item["id"])
                self.labels.setdefault(k, label.lower() if label.isupper() else label)

    def strength(self, item: dict, key: str) -> tuple:
        """Quão direto a opção mexe no conceito: relação semântica/mapa forte, tag, tipo, menção, só texto."""
        best = 9
        for r in item["relacoes"]:
            if r["conceito"] == key:
                best = min(best, REL_RANK.get(r["rel"], 4))
        for m in item["mapa"]:
            if m["conceito"] == key:
                best = min(best, REL_RANK.get(m["verbo"], 4))
        if any(_concept(t) == key for t in item["tags"]):
            best = min(best, 2)
        if best == 9 and any(_concept(t) == key for t in item["tipos"]):
            best = 5
        if best == 9 and any(m["conceito"] == key for m in item["mencoes"]):
            best = 6
        return (best,)

    def line_for(self, item: dict, key: str | None, q: str | None) -> str:
        words = [w for w in [(self.labels.get(key) or "") if key else "", q or ""] if w]
        for w in words:
            pw = plain(w)
            hit = [t for t in item["textos"] if pw and pw in plain(t)]
            if hit:
                return sorted(hit, key=lambda t: (line_rank(t), len(t)))[0]
        if key:
            for m in item["mapa"]:
                if m["conceito"] == key and m.get("texto"):
                    return m["texto"]
        return item["textos"][0] if item["textos"] else ""


def plain_markup(text: str) -> str:
    return re.sub(r"\[([^\[\]]+)\]", lambda m: m.group(1).split("|")[-1], str(text or ""))


def _dedup(rows: list, keys: tuple) -> list:
    out, seen = [], set()
    for r in rows:
        k = tuple(r.get(x) for x in keys)
        if k not in seen:
            seen.add(k)
            out.append(r)
    return out


def index(eco=None) -> Index:
    catalog = _catalog()
    if eco is None:
        from src import economy
        eco = economy.current_map()
    key = (id(catalog), id(eco))
    if _index_cache.get("key") != key:
        _index_cache["key"], _index_cache["index"] = key, Index(catalog, eco)
    return _index_cache["index"]


def _public(item: dict, line: str = "", compat: str | None = None) -> dict:
    out = {k: v for k, v in item.items() if not k.startswith("_") and k != "textos"}
    out["texto"] = _short(line)
    out["n_textos"] = len(item["textos"])
    if compat:
        out["compat"] = compat
    return out


def options(keyword: str | None = None, q: str | None = None, grupo: str | None = None, skill: str | None = None,
            offset: int = 0, limit: int = 40, eco=None) -> dict:
    """Todas as opções de um conceito (tag, tipo, relação ou recurso), filtradas por palavra e grupo, com contagem por grupo."""
    idx = index(eco)
    key = _concept(keyword) if keyword else ""
    qp = plain(q).strip() if q else ""
    if not key and not qp:
        raise ValueError("informe keyword (conceito, tag) ou q (palavra)")
    if key:
        ids = set(idx.by_concept.get(key, set()))
        label = plain(idx.labels.get(key) or keyword)
        # texto que cita o conceito sem ligação declarada (a semântica não pega tudo)
        if len(label) >= 4:
            ids |= {i for i, it in idx.items.items() if label in it["_busca"]}
    else:
        ids = set(idx.items)
    if qp:
        words = qp.split()
        ids = {i for i in ids if all(w in idx.items[i]["_busca"] for w in words)}
    skill_entity = None
    if skill:
        found = idx.catalog.exact_name(skill, {"SKILL", "META"})
        skill_entity = found[0] if found else None
        if skill_entity:
            ids.discard(skill_entity["id"])
    rows = [idx.items[i] for i in ids]
    counts = {g: 0 for g in GROUPS}
    for r in rows:
        counts[r["grupo"]] += 1
    if grupo:
        rows = [r for r in rows if r["grupo"] == grupo]
    lines = {r["id"]: idx.line_for(r, key or None, qp or None) for r in rows}
    compat: dict[str, str] = {}
    if skill_entity:
        entities = _entities([skill_entity["id"]] + [r["id"] for r in rows if r["tipo"] == "SUPPORT"])
        compat = {r["id"]: support_compat(entities.get(skill_entity["id"]), entities.get(r["id"])) for r in rows if r["tipo"] == "SUPPORT"}
    compat_rank = {"incompatible": 1}  # incompatível por tipos vai para o fim; não verificado fica no lugar dele
    rows.sort(key=lambda r: (compat_rank.get(compat.get(r["id"]), 0), (idx.strength(r, key) if key else (0,)),
                             line_rank(lines[r["id"]]), KIND_ORDER.get(r["tipo"], 20), r["nome"].casefold()))
    offset, limit = max(0, int(offset or 0)), max(1, min(120, int(limit or 40)))
    page = rows[offset:offset + limit]
    out = []
    for r in page:
        item = _public(r, lines[r["id"]], compat.get(r["id"]))
        item["forca"] = idx.strength(r, key)[0] if key else None
        out.append(item)
    return {"conceito": key or None, "label": (idx.labels.get(key) if key else None) or keyword, "q": q or None,
            "grupo": grupo or None, "total": len(rows), "por_grupo": counts, "grupos": GROUPS, "offset": offset,
            "limit": limit, "opcoes": out,
            "aviso": "Relações e tags são pistas do texto do jogo, não prova de sinergia nem nota de poder."}


def conditions_list(eco=None) -> dict:
    """Todas as condições do jogo para a aba Condições: lidas pelo PoB (com a opção de config que as liga), escritas
    no jogo sem leitura do PoB e as que o PoB conhece sem texto no PoE 2. Clicar numa abre o conceito no explorador."""
    idx = index(eco)
    c = idx.condicoes
    strip = lambda rows: [{k: v for k, v in r.items() if k not in ("ids", "_rx")} for r in rows]
    table = resource_config()
    rows = strip(c["pob"])
    for r in rows:
        r["liga_no_medidor"] = bool(r.get("config_principal") and r["config_principal"] in table.get(r.get("recurso"), {}))
    return {"pob": rows, "texto": strip(c["texto"]),
            "sem_texto": [{"nome": r["nome"], "ator": r["ator"], "config_principal": r.get("config_principal")} for r in c["sem_texto"]],
            "atores": conditions_actor_labels(),
            "aviso": "Frase -> condição é a leitura do PoB (ModParser); as do texto sem leitura do PoB não ligam nada no "
                     "PoB e o 'pendente' fica para o jogo. Nenhuma é prova de sinergia."}


CONCEPT_ORIGINS = {"tag": "Tags do jogo", "recurso": "Recursos do mapa de economia", "condicao": "Condições",
                   "relacao": "Relações do texto (gera, exige, amplifica...)", "tipo": "Tipos de gem e regras de support",
                   "mencao": "Mencionados no texto"}


def concepts_list(eco=None) -> dict:
    """Todos os conceitos do explorador (tags, recursos do mapa, condições, relações, tipos, menções) com quantas peças
    tocam cada um e por quais origens. Clicar num abre as opções dele, como um chip."""
    idx = index(eco)
    origins: dict[str, set] = {}

    def mark(key, origin):
        if key:
            origins.setdefault(key, set()).add(origin)

    for item in idx.items.values():
        for t in item["tags"]:
            mark(_concept(t), "tag")
        for m in item["mapa"]:
            mark(m.get("conceito"), "recurso")
        for r in item["relacoes"]:
            mark(r.get("conceito"), "relacao")
        for t in item["tipos"]:
            mark(_concept(t), "tipo")
        for x in item["regras"]:
            if x["rel"] == "ACEITA":
                mark(x.get("conceito"), "tipo")
        for m in item["mencoes"]:
            mark(m.get("conceito"), "mencao")
    for row in idx.condicoes["pob"] + idx.condicoes["texto"]:
        mark(row.get("conceito"), "condicao")
    rows = []
    for key, ids in idx.by_concept.items():
        if not ids or key not in idx.labels:
            continue
        by_group: dict[str, int] = {}
        for i in ids:
            g = idx.items[i]["grupo"] if i in idx.items else None
            if g:
                by_group[g] = by_group.get(g, 0) + 1
        orig = sorted(origins.get(key) or {"mencao"}, key=list(CONCEPT_ORIGINS).index)
        rows.append({"label": idx.labels[key], "conceito": key, "n": len(ids), "por_grupo": by_group, "origens": orig})
    rows.sort(key=lambda r: (-r["n"], r["label"].casefold()))
    return {"conceitos": rows, "origens": CONCEPT_ORIGINS, "grupos": GROUPS,
            "aviso": "Conceitos lidos do texto do jogo, das tags e do mapa de economia: pistas de busca, não prova de sinergia."}


def conditions_actor_labels() -> dict:
    from src.lab import conditions
    return dict(conditions.ACTOR_LABEL)


def entity(eid: str, skill: str | None = None, eco=None) -> dict:
    """Uma opção inteira: todos os textos, tags, tipos, relações semânticas e o que o mapa lê nela."""
    idx = index(eco)
    item = idx.items.get(eid)
    if not item:
        raise ValueError("registro não encontrado no índice do brainstorm")
    out = {k: v for k, v in item.items() if not k.startswith("_")}
    if skill and item["tipo"] == "SUPPORT":
        found = idx.catalog.exact_name(skill, {"SKILL", "META"})
        if found:
            ents = _entities([found[0]["id"], eid])
            out["compat"] = support_compat(ents.get(found[0]["id"]), ents.get(eid))
    return out


def skill_keywords(name: str, eco=None) -> dict:
    """Ponto de partida do fluxo: a skill com todas as tags, tipos e relações (as genéricas marcadas)."""
    idx = index(eco)
    found = idx.catalog.exact_name(name, {"SKILL", "META"})
    if not found:
        raise ValueError(f'skill "{name}" não encontrada no catálogo')
    item = idx.items.get(found[0]["id"])
    return entity(found[0]["id"], eco=eco) if item else {"nome": name}


# ---------- galeria de skills (como o poedb: ícone, tier, categoria, tags, texto) ----------
ATTR_TAGS = {"strength", "dexterity", "intelligence", "grants_active_skill"}
COLOR_ATTR = {"r": "STR", "g": "DEX", "b": "INT", "w": "—"}
GEM_LEVELS = (1, 20)  # custo mostrado no nível 1 e no 20 da gema


def _gem_rows() -> dict:
    """Linhas do skill_gems do RePoE por metadata id (ícone, tier, categoria, supports recomendados)."""
    if "gems" not in _index_cache:
        from src import assets
        try:
            _index_cache["gems"] = assets.skill_gems()
        except Exception:  # sem rede e sem snapshot: a galeria sai sem ícone nem tier
            _index_cache["gems"] = {}
    return _index_cache["gems"]


def _skill_rows() -> dict:
    """skills.min.json do snapshot RePoE mais recente (custo, reserva, cooldown, tempo de uso, armas)."""
    if "skills" not in _index_cache:
        from src import assets
        rows = {}
        for path in assets._snapshot_candidates("skills.min.json"):
            try:
                rows = json.loads(path.read_text(encoding="utf-8"))
                break
            except (OSError, json.JSONDecodeError):
                continue
        _index_cache["skills"] = rows
    return _index_cache["skills"]


def _icon(row: dict | None) -> str:
    from src import assets
    return assets.image_url((row or {}).get("icon_dds_file") or "") if row else ""


def _gem_brief(e: dict, gem: dict | None) -> dict:
    desc = ""
    for c in e.get("components") or []:
        for t in c.get("texts") or []:
            if str(t.get("path", "")).endswith("active_skill.description"):
                desc = plain_markup(t.get("text") or "")
                break
        if desc:
            break
    tier = int((gem or {}).get("crafting_level") or 0)
    cats = list((gem or {}).get("crafting_types") or [])
    if e["kind"] == "META" or (gem or {}).get("gem_type") == "spirit":
        cats = cats or ["Spirit"]
    return {"id": e["id"], "nome": e["name"], "tipo": e["kind"], "icone": _icon(gem), "cor": e.get("color") or "w",
            "atributo": COLOR_ATTR.get(e.get("color") or "w", "—"), "tier": tier, "categorias": cats,
            "concedida": not tier and e["kind"] == "SKILL",
            "tags": [t for t in e.get("tags") or [] if t not in ATTR_TAGS], "descricao": desc}


def skill_gallery() -> dict:
    """Todas as gems de skill e de Spirit lançadas, com ícone e o que a carta do poedb mostra; filtros feitos no cliente."""
    if "gallery" in _index_cache:
        return _index_cache["gallery"]
    gems = _gem_rows()
    out, seen = [], set()
    for e in _catalog().ordered:
        if e["kind"] not in ("SKILL", "META") or "DNT" in e["name"] or not e.get("selectable", True):
            continue
        if e.get("availability") not in (None, "", "released"):
            continue
        key = e["name"].casefold()
        if key in seen:  # Axe Slash e afins existem uma vez por arma: um cartão só
            continue
        seen.add(key)
        out.append(_gem_brief(e, gems.get(e.get("source_id"))))
    out.sort(key=lambda g: (g["concedida"], g["tier"] or 99, g["nome"].casefold()))
    cats = sorted({c for g in out for c in g["categorias"]})
    tags: dict[str, int] = {}
    for g in out:
        for t in g["tags"]:
            tags[t] = tags.get(t, 0) + 1
    res = {"skills": out, "categorias": cats, "tags": sorted(tags.items(), key=lambda x: (-x[1], x[0])),
           "fonte": "catálogo RePoE (skill_gems, skills); arte servida pelo image.ggpk.exposed",
           "aviso": "Tier = nível da gema bruta que a corta (crafting_level); sem tier = concedida por item, nó, ascendência ou arma."}
    _index_cache["gallery"] = res
    return res


def _level_value(per_level: dict, level: int, key: str):
    """Valor de `key` no nível pedido: o per_level só traz o que muda, então vale o último nível <= o pedido."""
    best = None
    for lv in sorted(per_level, key=int):
        if int(lv) > level:
            break
        if key in (per_level[lv] or {}):
            best = per_level[lv][key]
    return best


def skill_sheet(name: str, eco=None) -> dict:
    """Ficha de uma gem: cada efeito com descrição, linhas e tipos; custo, reserva, cooldown, tempo de uso, armas,
    supports recomendados e as keywords que o núcleo do brainstorm teria."""
    cat = _catalog()
    found = cat.exact_name(name, {"SKILL", "META"})
    if not found:
        raise ValueError(f'skill "{name}" não encontrada no catálogo')
    e = found[0]
    gem = _gem_rows().get(e.get("source_id"))
    out = _gem_brief(e, gem)
    skills = _skill_rows()
    effects = []
    for c in e.get("components") or []:
        desc = next((plain_markup(t.get("text") or "") for t in c.get("texts") or []
                     if str(t.get("path", "")).endswith("active_skill.description")), "")
        # linha por nível da gema: mostra o nível 1 e o 20 (o per_level vai até o 40, que nenhum personagem usa)
        by_shape: dict[str, dict] = {}
        for t in c.get("texts") or []:
            text = plain_markup(t.get("text") or "").strip()
            if not text or text == desc:
                continue
            m = re.search(r"per_level\.(\d+)\.", str(t.get("path", "")))
            lv = int(m.group(1)) if m else None
            slot = by_shape.setdefault(re.sub(r"\d+(?:\.\d+)?", "#", text), {"texto": text, "_lv": lv, "nivel1": None})
            if lv is None:
                slot["texto"] = text
            else:
                if lv == GEM_LEVELS[0]:
                    slot["nivel1"] = text
                if lv <= GEM_LEVELS[1] and (slot["_lv"] is None or lv >= slot["_lv"] or slot["_lv"] > GEM_LEVELS[1]):
                    slot["texto"], slot["_lv"] = text, lv
        lines = []
        for slot in by_shape.values():
            row_ = {"texto": slot["texto"]}
            if slot["_lv"] is not None:
                row_["nivel"] = slot["_lv"]
                if slot["nivel1"] and slot["nivel1"] != slot["texto"]:
                    row_["nivel1"] = slot["nivel1"]
            lines.append(row_)
        row = skills.get(c["id"]) or {}
        per, static = row.get("per_level") or {}, row.get("static") or {}
        info = {}
        if row.get("cast_time"):
            info["tempo_de_uso"] = f"{row['cast_time'] / 1000:g} s"
        for key, label in (("costs", "custo"), ("reservations", "reserva")):
            vals = [static.get(key)] if static.get(key) else [_level_value(per, lv, key) for lv in GEM_LEVELS]
            if any(vals):
                shown = [", ".join(f"{v} {k}" for k, v in (x or {}).items()) or "0" for x in vals]
                info[label] = (shown[0] if len(set(shown)) == 1
                               else " → ".join(shown) + f" (nível {GEM_LEVELS[0]} → {GEM_LEVELS[1]})")
        cd = static.get("cooldown") or _level_value(per, GEM_LEVELS[0], "cooldown")
        if cd:
            info["recarga"] = f"{cd / 1000:g} s"
        uses = static.get("stored_uses") or _level_value(per, GEM_LEVELS[0], "stored_uses")
        if uses and uses > 1:
            info["usos"] = uses
        if static.get("attack_speed_multiplier"):
            info["velocidade_de_ataque"] = f"{static['attack_speed_multiplier']:+g}%"
        weapons = (row.get("active_skill") or {}).get("weapon_restrictions") or []
        effects.append({"id": c["id"], "nome": c.get("name") or e["name"], "descricao": desc,
                        "linhas": lines, "tipos": sorted(_label(t) for t in c.get("types") or []),
                        "armas": weapons, "dados": info})
    out["efeitos"] = effects
    gems = _gem_rows()
    recs = []
    for mid in (gem or {}).get("recommended_supports") or []:
        g = gems.get(mid) or gems.get(mid.replace("/Gem/", "/Gems/"))
        if g:
            recs.append({"nome": (g.get("base_item") or {}).get("display_name") or mid.rsplit("/", 1)[-1], "icone": _icon(g)})
    out["supports_recomendados"] = recs
    try:
        eco = eco or __import__("src.economy", fromlist=["current_map"]).current_map()
        si, _record_ = _record(eco, e["name"])
        out["keywords"] = keywords_of(eco, si)
    except ValueError:
        out["keywords"] = []
    return out


def gem_icons() -> dict[str, str]:
    """Ícone por metadata id, para os cartões do explorador."""
    return {mid: _icon(r) for mid, r in _gem_rows().items() if isinstance(r, dict) and r.get("icon_dds_file")}


# ---------- ponto de partida por atributo: classe/ascendência, armas, uniques e gems de STR, DEX, INT ----------
ATTRS = ("STR", "DEX", "INT")
_REQ_ATTR = {"strength": "STR", "dexterity": "DEX", "intelligence": "INT"}
_CLASS_ATTR = {"Str": ("STR",), "Dex": ("DEX",), "Int": ("INT",), "StrDex": ("STR", "DEX"), "DexInt": ("DEX", "INT"),
               "StrInt": ("STR", "INT"), "StrDexInt": ATTRS}
# Ascendências que ainda não existem no RePoE instalado (notas 1.0, 2026-12-08): classe e pasta de atributo [VERIFY]
NEW_ASCENDANCIES = {"Knight": ("Duelist", "StrDex"), "Master at Arms": ("Duelist", "StrDex"),
                    "Assassin": ("Shadow", "DexInt"), "Infiltrator": ("Shadow", "DexInt")}
WEAPON_CLASSES = {"One Hand Mace": "Mace", "Two Hand Mace": "Mace", "Warstaff": "Quarterstaff", "Bow": "Bow",
                  "Crossbow": "Crossbow", "Spear": "Spear", "Claw": "Claw", "Dagger": "Dagger", "One Hand Sword": "Sword",
                  "Two Hand Sword": "Sword", "One Hand Axe": "Axe", "Two Hand Axe": "Axe", "Flail": "Flail",
                  "Sceptre": "Sceptre", "Staff": "Staff", "Wand": "Wand", "Talisman": "Talisman", "Focus": "Focus",
                  "Shield": "Shield", "Buckler": "Buckler", "Quiver": "Quiver"}
WEAPON_LABEL = {"Warstaff": "Quarterstaff"}


def _attr_set(req: dict | None) -> tuple:
    return tuple(a for k, a in _REQ_ATTR.items() if (req or {}).get(k))


def _fit(have: tuple, chosen: tuple) -> str | None:
    """exato: a peça pede os atributos escolhidos; parcial: pede só parte deles; livre: não pede nenhum."""
    if not have:
        return "livre"
    if set(have) == set(chosen):
        return "exato"
    return "parcial" if set(have) <= set(chosen) else None


def _mapa_curto(item: dict | None) -> list:
    return [{"verbo": m["verbo"], "conceito": m["conceito"], "recurso": m["recurso"]} for m in (item or {}).get("mapa") or []
            if m.get("conceito") and m["recurso"] not in GENERIC_RESOURCES]


def _bases_by_name() -> dict:
    if "bases_by_name" not in _index_cache:
        from src import assets
        rows = {}
        try:
            for r in assets.base_items().values():
                if isinstance(r, dict) and r.get("name") and r.get("release_state") == "released":
                    rows.setdefault(r["name"], r)
        except Exception:
            pass
        _index_cache["bases_by_name"] = rows
    return _index_cache["bases_by_name"]


def _unique_art() -> dict:
    """Arte do unique por nome (RePoE uniques; a arte alternativa só quando não há a normal)."""
    if "unique_art" not in _index_cache:
        from src import assets
        art = {}
        try:
            for r in assets.uniques().values():
                dds = ((r or {}).get("visual_identity") or {}).get("dds_file") or ""
                if r.get("name") and dds and (r["name"] not in art or not r.get("is_alternate_art")):
                    art[r["name"]] = assets.image_url(dds)
        except Exception:  # sem rede e sem cache: os cartões saem sem arte
            pass
        _index_cache["unique_art"] = art
    return _index_cache["unique_art"]


def _ascendancy_rows() -> dict:
    from src import assets
    for path in assets._snapshot_candidates("ascendancies.min.json"):
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
    return {}


def _weapons(chosen: tuple) -> list:
    from src import assets
    by_class: dict[str, list] = {}
    for r in _bases_by_name().values():
        if r.get("item_class") in WEAPON_CLASSES:
            by_class.setdefault(r["item_class"], []).append(r)
    out = []
    for cls, rows in by_class.items():
        sets: dict[tuple, int] = {}
        for r in rows:
            s = _attr_set(r.get("requirements"))
            if s:
                sets[s] = sets.get(s, 0) + 1
        if not sets:
            continue
        main = max(sets.items(), key=lambda x: x[1])[0]
        fit = _fit(main, chosen)
        if fit not in ("exato", "parcial"):
            continue
        rows.sort(key=lambda r: ((r.get("requirements") or {}).get("level") or 0, r["name"]))
        first = rows[0]
        out.append({"id": "arma:" + cls, "nome": WEAPON_LABEL.get(cls, cls), "classe": cls, "tipo": "ARMA",
                    "conceito": WEAPON_CLASSES[cls], "atributos": list(main), "encaixe": fit,
                    "imagem": assets.image_url(((first.get("visual_identity") or {}).get("dds_file")) or ""),
                    "bases": len(rows), "exemplos": [rows[0]["name"], rows[len(rows) // 2]["name"], rows[-1]["name"]],
                    "outras": {"/".join(k): n for k, n in sets.items() if k != main}})
    out.sort(key=lambda w: (w["encaixe"] != "exato", w["nome"]))
    return out


def _ascendancies(idx, chosen: tuple) -> list:
    from src import assets
    cat = idx.catalog
    nodes: dict[str, list] = {}
    for it in idx.items.values():
        if it["tipo"] != "ASCENDANCY_NODE" or not it.get("ascendencia") or it["nome"] in ("", "Passive Point"):
            continue
        e = (getattr(cat, "entries", None) or {}).get(it["id"]) or {}
        if not (e.get("is_notable") or e.get("is_keystone") or it.get("camada")):
            continue  # nó da camada de notas (ascendência nova): entra como hipótese
        nodes.setdefault(it["ascendencia"], []).append({"id": it["id"], "nome": it["nome"], "textos": it["textos"],
                                                        "mapa": _mapa_curto(it), "tags": it["tags"],
                                                        "fonte": it.get("fonte") if it.get("camada") else ""})
    out = []
    rows = dict(_ascendancy_rows())
    for name, (cls, folder) in NEW_ASCENDANCIES.items():
        # ascendência que só existe na camada de notas: card sem imagem, marcado como hipótese
        if name in nodes and not any((r.get("name") or "") == name for r in rows.values()):
            rows["notas:" + name] = {"name": name, "character": [f"Art/2DArt/{folder}/x", cls], "hipotese": True}
    for key, r in rows.items():
        name = r.get("name") or ""
        if not name or "DNT" in name or r.get("disabled"):
            continue
        ch = r.get("character") or []
        folder = (ch[0].split("/")[2] if ch and isinstance(ch[0], str) and ch[0].count("/") >= 3 else "")
        have = _CLASS_ATTR.get(folder, ())
        fit = _fit(have, chosen)
        if fit not in ("exato", "parcial"):
            continue
        ns = sorted(nodes.get(name, []), key=lambda n: n["nome"])
        # o que a ascendência mexe, somado dos seus notáveis: recursos do mapa (com quantos nós tocam cada um) e tags
        recursos: dict[tuple, dict] = {}
        for n in ns:
            for m in n["mapa"]:
                k = (m["verbo"], m["conceito"])
                row = recursos.setdefault(k, dict(m, nos=0))
                row["nos"] += 1
        tags: dict[str, int] = {}
        for n in ns:
            for t in n["tags"]:
                tags[t] = tags.get(t, 0) + 1
        out.append({"id": "asc:" + key, "nome": name, "classe": ch[1] if len(ch) > 1 else "", "tipo": "ASCENDENCIA",
                    "atributos": list(have), "encaixe": fit, "imagem": assets.image_url(r.get("passive_tree_image") or "").replace("format=png", "format=jpg"),
                    "frase": r.get("flavour_text") or "", "nos": ns, "hipotese": bool(r.get("hipotese")),
                    "mapa": sorted(recursos.values(), key=lambda m: (-m["nos"], m["recurso"])),
                    "tags": [t for t, _n in sorted(tags.items(), key=lambda x: (-x[1], x[0]))]})
    out.sort(key=lambda a: (a["encaixe"] != "exato", a["classe"], a["nome"]))
    return out


def _uniques(idx, chosen: tuple) -> list:
    bases, art = _bases_by_name(), _unique_art()
    out = []
    for it in idx.items.values():
        if it["tipo"] not in ("UNIQUE", "JEWEL_UNIQUE"):
            continue
        base = bases.get(it.get("base") or "") or {}
        have = _attr_set(base.get("requirements"))
        fit = _fit(have, chosen)
        if not fit:
            continue
        out.append({"id": it["id"], "nome": it["nome"], "tipo": it["tipo"], "base": it.get("base") or "",
                    "slot": base.get("item_class") or ("Jewel" if it["tipo"] == "JEWEL_UNIQUE" else ""),
                    "atributos": list(have), "encaixe": fit, "imagem": art.get(it["nome"], ""), "textos": it["textos"],
                    "tags": it["tags"], "mapa": _mapa_curto(it), "degrau": it.get("degrau"), "raio": it.get("raio"),
                    "nivel": (base.get("requirements") or {}).get("level") or 0})
    order = {"exato": 0, "parcial": 1, "livre": 2}
    out.sort(key=lambda u: (order[u["encaixe"]], u["slot"], u["nome"]))
    return out


def _gems(idx, chosen: tuple) -> tuple[list, list]:
    cols = {c for c, a in COLOR_ATTR.items() if a in chosen}
    skills = []
    for s in skill_gallery()["skills"]:
        if s["cor"] in cols:
            skills.append({**s, "atributos": [s["atributo"]], "mapa": _mapa_curto(idx.items.get(s["id"]))})
    icons, sups = gem_icons(), []
    for e in idx.catalog.ordered:
        if e["kind"] != "SUPPORT" or (e.get("color") or "w") not in cols or e["id"] not in idx.items:
            continue
        it = idx.items[e["id"]]
        sups.append({"id": e["id"], "nome": e["name"], "tipo": "SUPPORT", "cor": e.get("color"),
                     "atributos": [COLOR_ATTR[e.get("color")]], "icone": icons.get(e.get("source_id") or "", ""),
                     "textos": it["textos"][:4], "tags": it["tags"], "mapa": _mapa_curto(it),
                     "linhagem": "lineage" in (e.get("tags") or [])})
    sups.sort(key=lambda s: (s["linhagem"], s["nome"].casefold()))
    return skills, sups


def entry_by_attributes(atributos, eco=None) -> dict:
    """Ponto de partida do brainstorm pelo atributo (um, dois ou os três): as classes e ascendências, as armas, os uniques
    e as gems que pedem esses atributos, cada peça com o que o mapa de economia lê nela (para ver o que liga com o quê)."""
    chosen = tuple(a for a in ATTRS if a in {str(x).strip().upper()[:3] for x in (atributos or [])})
    if not chosen:
        raise ValueError("escolha um ou mais atributos: STR, DEX, INT")
    idx = index(eco)
    skills, sups = _gems(idx, chosen)
    return {"atributos": list(chosen), "ascendencias": _ascendancies(idx, chosen), "armas": _weapons(chosen),
            "uniques": _uniques(idx, chosen), "skills": skills, "supports": sups,
            "fonte": "RePoE (ascendancies, base_items, uniques, skill_gems) e dados do PoB (texto dos uniques); "
                     "arte do image.ggpk.exposed",
            "aviso": "Atributo da peça = o que a base ou a classe pede (exato: os escolhidos; parcial: parte deles; livre: "
                     "nenhum). As ligações vêm do mapa de economia sobre o texto: pistas, não prova de sinergia."}


# ---------- medidor: o resultado final do fluxo no PoB, com o que cada vetor soma ----------
MEASURE_FIELDS = ["CombinedDPS", "CombinedAvg", "TotalDPS", "AverageDamage", "TotalDot", "PoisonDPS", "BleedDPS",
                  "IgniteDPS", "PoisonDamage", "BleedDamage", "IgniteDamage", "TotalEHP", "Life"]
OUT_OF_METER = {"não funciona", "caro demais", "atrapalha"}  # descartados e proibidos não entram no fluxo medido
MOD_KINDS = {"NOTABLE", "KEYSTONE", "PASSIVE", "ASCENDANCY_NODE"} | ITEM_KINDS
MAX_SUPPORTS = 5  # encaixes de uma gem no fim de jogo; a campanha tem menos (o juiz cobra)
HISTORY_MAX = 60


SIDE_STATS = {"ProjectileCount": "projéteis", "CritChance": "chance de crítico %", "HitChance": "chance de acerto %",
              "AreaOfEffectRadiusMetres": "raio (m)", "Duration": "duração (s)", "Speed": "usos por segundo",
              "PoisonChance": "chance de poison %", "PoisonDPS": "poison DPS", "BleedChance": "chance de bleed %",
              "BleedDPS": "bleed DPS", "IgniteChance": "chance de ignite %", "IgniteDPS": "ignite DPS", "TotalEHP": "EHP"}
MEASURE_FIELDS = sorted(set(MEASURE_FIELDS) | set(SIDE_STATS))
WEAPON_FILES = {"axe", "bow", "claw", "crossbow", "dagger", "flail", "mace", "quarterstaff", "spear", "staff", "sword",
                "wand", "sceptre", "talisman", "fishing"}
OFFHAND_FILES = {"shield", "quiver", "focus", "buckler"}
GEAR_SLOT = {"body": "Body Armour", "helmet": "Helmet", "gloves": "Gloves", "boots": "Boots", "amulet": "Amulet",
             "ring": "Ring 1", "belt": "Belt"}


def _unique_item(name: str) -> dict | None:
    """Unique do PoB como item equipável: slot pela base e o texto que o PoB lê (mods locais valem na arma)."""
    from src.lab import data
    try:
        u = next((x for x in data.load_uniques() if x["name"] == name), None)
        base = data.all_bases().get(u["base"]) if u else None
    except Exception:
        return None
    if not u or not base:
        return None
    file = base.get("file", "").rsplit(".", 1)[0]
    slot = "Weapon 1" if file in WEAPON_FILES else "Weapon 2" if file in OFFHAND_FILES else GEAR_SLOT.get(file)
    if not slot:
        return None  # joia e afins: sem slot simples, vão como linhas de mod
    imp = [x for x in (base.get("implicit") or "").split(NL) if x]
    rest = list(u["lines"])
    for line in imp:  # a lista de uniques do PoB já traz o implícito como primeira linha
        if rest and rest[0] == line:
            rest.pop(0)
    text = NL.join(["Rarity: UNIQUE", u["name"], u["base"], "Item Level: 80", f"Implicits: {len(imp)}", *imp, *rest])
    return {"slot": slot, "texto": text, "base": u["base"], "arquivo": file}


# Config honesta (método, regra 8): condição do inimigo, carga ou buff só fica ligada no PoB quando uma peça do fluxo
# (ou a skill do núcleo) gera o recurso, pelo mapa de economia. Sem isso, peça que lê "inimigo com maim" mede 0.
_EXPOSURE = {"conditionEnemyFireExposure": True, "conditionEnemyColdExposure": True, "conditionEnemyLightningExposure": True}
RESOURCE_CONFIG = {
    "maim": {"conditionEnemyMaimed": True}, "poison": {"conditionEnemyPoisoned": True},
    "bleed": {"conditionEnemyBleeding": True}, "bleeding": {"conditionEnemyBleeding": True},
    "ignite": {"conditionEnemyIgnited": True}, "shock": {"conditionEnemyShocked": True},
    "chill": {"conditionEnemyChilled": True}, "freeze": {"conditionEnemyFrozen": True},
    "power charge": {"usePowerCharges": True}, "frenzy charge": {"useFrenzyCharges": True},
    "endurance charge": {"useEnduranceCharges": True}, "curse": {"conditionEnemyCursed": True},
    "intimidate": {"conditionEnemyIntimidated": True}, "pin": {"conditionEnemyPinned": True},
    "heavy stun": {"conditionEnemyHeavyStunned": True}, "armour break": {"conditionEnemyArmourBroken": True},
    "exposure": _EXPOSURE, "onslaught": {"buffOnslaught": True},
    # 2026-12-09: Orb of Storms / Lightning Warp no fluxo deixam a Infusion que o Arc (e o Flame Wall) consomem; sem isto
    # o medidor nunca ligava o "Lightning Infused?" do PoB e o ganho principal do Arc infundido ficava fora.
    "lightning infusion": {"arcLightningInfused": True, "flameWallInfused": True},
}
PRODUCER_RELATIONS = {"PRODUCES", "GENERATES", "CREATES", "ENABLES"}
ROLE_VERBS = {"PRODUCES", "CONSUMES", "READS", "REPLICATES", "UNLOCKS", "AMPLIFIES", "CONVERTS", "LIMITS"}
REL_VERB = {"PRODUCES": "PRODUCES", "GENERATES": "PRODUCES", "CREATES": "PRODUCES", "ENABLES": "PRODUCES",
            "CONSUMES": "CONSUMES", "REQUIRES": "READS", "AMPLIFIES": "AMPLIFIES"}
# o mapa e a semântica erram em dois casos que ligariam config sem produtor: negação ("cannot generate Frenzy
# Charges", Ferocity) e condição ("Generating a Power Charge ... Empowers", Empowered Sparks lê, não gera)
_NEGATED = re.compile(r"\b(?:cannot|can't|can not|never)\s+(?:be\s+)?(?:generate|gain|create|apply|inflict|grant)\w*\s+([^.,;/]+)", re.I)
_CONDITION = re.compile(r"^\s*(?:when\s+|on\s+|while\s+|after\s+)?(?:generating|gaining|consuming)\b"
                        r"|\bwhen(?:ever)?\s+you\s+(?:gain|generate|consume)\b|\badditional\b", re.I)


def resource_links(item: dict | None, quiet=frozenset()) -> dict:
    """{conceito: (rótulo, {verbos})} das ligações da peça com recursos (mapa de economia e relações semânticas), sem
    os "gera" que o texto nega ou que são condição de outro efeito."""
    item = item or {}
    negated = [plain(m.group(1)) for t in item.get("textos") or [] for m in _NEGATED.finditer(t)]
    no_gen = lambda label: any(plain(label).rstrip("s") in n for n in negated)
    out: dict[str, tuple] = {}
    for m in item.get("mapa") or []:
        if m["verbo"] not in ROLE_VERBS or not m.get("conceito") or plain(m["recurso"]) in quiet:
            continue
        verb = m["verbo"]
        if verb == "PRODUCES" and (_CONDITION.search(m.get("texto") or "") or no_gen(m["recurso"])):
            verb = "READS"
        out.setdefault(m["conceito"], (m["recurso"], set()))[1].add(verb)
    for r in item.get("relacoes") or []:
        verb = REL_VERB.get(r["rel"])
        if not verb or not r.get("conceito") or plain(r["label"]) in quiet:
            continue
        if verb == "PRODUCES" and (no_gen(r["label"]) or _CONDITION.search(r.get("condicao") or "")):
            verb = "READS"
        out.setdefault(r["conceito"], (r["label"].lower(), set()))[1].add(verb)
    return out


def resource_config() -> dict:
    """RESOURCE_CONFIG mais as condições do jogo ligadas a um recurso do mapa (conditions.py): quem gera "low life",
    "surrounded" ou "ignite" liga a opção do PoB da condição. As escritas à mão em RESOURCE_CONFIG vencem."""
    if "resource_config" not in _index_cache:
        out = {k: dict(v) for k, v in RESOURCE_CONFIG.items()}
        try:
            from src import economy
            from src.lab import conditions
            res = _lexicon(economy.current_map())
            for c in conditions.pob_conditions():
                if c["ator"] not in ("self", "enemy"):
                    continue
                r = conditions.resource_for(c, res)
                cfg = conditions.config_values(c)
                # condição do próprio personagem com nome de ailment (Ignited em você) não liga o ailment no inimigo
                if r and cfg and r not in out and (c["ator"] == "enemy" or c["classe"] == "estado" and r not in _ENEMY_STATES):
                    out[r] = cfg
        except (FileNotFoundError, OSError):
            pass
        _index_cache["resource_config"] = out
    return _index_cache["resource_config"]


_ENEMY_STATES = {"ignite", "shock", "chill", "freeze", "poison", "bleed", "bleeding", "curse", "maim", "hinder", "blind",
                 "daze", "electrocute", "immobilise", "heavy stun", "armour break", "exposure", "mark", "slow", "pin"}


def produced_config(item: dict | None) -> dict:
    """Variáveis de config do PoB que a peça liga porque gera o recurso (resource_config)."""
    cfg, table = {}, resource_config()
    for _key, (label, verbs) in resource_links(item).items():
        if "PRODUCES" in verbs:
            cfg.update(table.get(plain(label), {}))
    return cfg


HIT_AILMENT_CHANCE = {"ignite": "IgniteChance", "bleed": "BleedChance", "poison": "PoisonChance"}
HIT_AILMENT_MIN_CHANCE = 25  # % por hit: acima disso o alvo fica em ignite/bleed/poison quase sempre [VERIFY]


def hit_ailment_config(core: dict | None, row: dict) -> dict:
    """Config do ailment que o hit da própria skill aplica: o inimigo conta como em ignite, bleed ou poison quando o PoB
    mostra chance desse ailment de HIT_AILMENT_MIN_CHANCE% ou mais por hit na skill sozinha (`row`); chill quando o hit é de frio (no PoE 2 todo hit de frio dá
    chill [VERIFY]). Shock e freeze dependem de chance ou acúmulo: só com um gerador escrito no texto."""
    from src.lab import hit_spread
    cfg, table = {}, resource_config()
    for ail, why in hit_spread._ailments_of(core or {}).items():
        field = HIT_AILMENT_CHANCE.get(ail)
        if (field and (row.get(field) or 0) >= HIT_AILMENT_MIN_CHANCE) or (ail == "chill" and "chance" not in why):
            cfg.update(table.get(ail, {}))
    return cfg


def core_item(idx, skill: str) -> dict | None:
    return next((it for it in idx.items.values() if it["nome"] == skill and it["grupo"] == "SKILL"), None)


def core_setup(state: dict, idx=None) -> tuple[list, dict]:
    """O resto do núcleo além da skill medida: as gemas META das peças (Spell Totem, Cast on ...) entram no grupo antes
    da skill e a medem por elas; as outras skills do núcleo e as peças com registro não são medidas, mas o que geram liga
    a config (Orb of Storms gera Lightning Infusion: o Arc mede infundido). Devolve (metas, config)."""
    idx = idx or index()
    n = state.get("nucleo") or {}
    metas, cfg = [], {}
    for name in list(n.get("skills") or [])[1:] + list(n.get("pecas") or []):
        it = next((x for x in idx.items.values() if x["nome"] == name and x["grupo"] == "SKILL"), None)
        if not it:
            continue
        if it["tipo"] == "META" and name in (n.get("pecas") or []):
            metas.append(name)
        cfg.update(produced_config(it))
    return metas, cfg


def class_for(lab, cls: str, ascendancy: str | None) -> str:
    """A classe-base da ascendência (Oracle -> Druid); sem ascendência, a classe dada."""
    if not ascendancy:
        return cls
    for name, c in (lab.classes or {}).items():
        if ascendancy in (c.get("ascendancies") or {}):
            return name
    raise ValueError(f"ascendência {ascendancy!r} não existe no PoB instalado")


def meter_plan(state: dict, idx=None) -> dict:
    """O que entra na medição: supports vão para o grupo da skill; uniques com slot são equipados (o PoB lê os mods
    locais); nós, joias e augments entram como linhas de mod (Custom Modifiers); o resto fica fora com o motivo."""
    idx = idx or index()
    sups, items, mods, fora, gone = [], [], [], [], []
    for v in state["vetores"]:
        if v["estado"] in OUT_OF_METER:
            gone.append({"id": v["id"], "nome": v["nome"], "estado": v["estado"]})
            continue
        item = idx.items.get(v.get("registro") or "") if v.get("registro") else None
        cfg = {"config": produced_config(item)} if produced_config(item) else {}
        if v.get("tipo") == "SUPPORT":
            sups.append({"id": v["id"], "nome": v["nome"], **cfg})
            continue
        equip = _unique_item(v["nome"]) if item and item["tipo"] in ("UNIQUE",) else None
        if equip:
            items.append({"id": v["id"], "nome": v["nome"], **equip, **cfg})
        elif item and item["tipo"] in MOD_KINDS and item["textos"]:
            mods.append({"id": v["id"], "nome": v["nome"], "linhas": list(item["textos"]), **cfg})
        else:
            why = ("sem registro do catálogo (vetor escrito à mão)" if not item else
                   "skill não se mede como vetor: entra no núcleo" if v.get("tipo") in ("SKILL", "META") else
                   f"tipo {v.get('tipo')} sem linhas de mod")
            fora.append({"id": v["id"], "nome": v["nome"], "motivo": why})
    return {"supports": sups, "itens": items, "mods": mods, "fora": fora, "descartados": gone,
            "assinatura": sorted(x["id"] for x in sups + items + mods)}


def _side(before: dict, after: dict, skip: str) -> dict:
    """Números do PoB que mudaram além da métrica: mostram o que o número principal não conta (ex.: projéteis)."""
    out = {}
    for k, label in SIDE_STATS.items():
        if k == skip:
            continue
        a, b = before.get(k) or 0, after.get(k) or 0
        if round(a, 2) != round(b, 2):
            out[label] = [round(a, 2), round(b, 2)]
    return out


def flow_runner(lab, skill: str, cls: str, level: int, weapon: str | None, hyp_mods: str, pick: dict,
                base_config: dict | None = None, metas=(), ascendancy: str | None = None):
    """run(peças) -> stats do PoB. Peça com `slot` é item equipado (um unique de arma toma o lugar da arma branca), com
    `lidas` são linhas de mod (Custom Modifiers), as outras são supports no grupo da skill. A config é a do inimigo
    mais `base_config` (o que a skill do núcleo gera) e o `config` de cada peça medida (o que ela gera). A primeira
    chamada escolhe a skill ativa e a parte; as outras medem a mesma. `metas` (Spell Totem) entram no grupo antes da
    skill, no nível da gema; `ascendancy` monta o personagem nela (Oracle), sem nós alocados."""
    from src.lab import bench
    from src.lab.engine import gem_level
    glevel = gem_level(level)
    cls = class_for(lab, cls, ascendancy)

    def run(pieces) -> dict:
        lab.new_build(cls, level, ascendancy=ascendancy, weapon=weapon)
        for it in pieces:
            if it.get("slot"):
                lab.equip(it["slot"], it["texto"])
        group = lab.group([(m, glevel, 0) for m in metas] + [(skill, glevel, 0)] + [(x["nome"], 1, 0) for x in pieces if not x.get("slot") and "lidas" not in x])
        lines = NL.join(x for x in [hyp_mods, *[l for m in pieces if "lidas" in m for l in m["lidas"]]] if x)
        config = {**bench.enemy_config(level), **(base_config or {})}
        for it in pieces:
            config.update(it.get("config") or {})
        return _pick_run(lab, group, {**config, "customMods": lines}, MEASURE_FIELDS, pick)
    return run


def measure_flow(lab, state: dict, family: str, cls: str, weapon: str | None, level: int, hyp_mods: str = "",
                 ascendancy: str | None = None) -> dict:
    """Base (a skill sozinha), fluxo (a skill com todos os vetores medíveis) e, para cada vetor, o fluxo sem ele:
    a diferença é o que o vetor soma no conjunto."""
    from src.lab import bench, hypothesis
    from src.lab.engine import gem_level
    skill = (state["nucleo"].get("skills") or [""])[0]
    if not skill:
        raise ValueError("o núcleo não tem skill")
    plan = meter_plan(state)
    glevel = gem_level(level)
    all_lines = [l for m in plan["mods"] for l in m["linhas"]]
    unread = set(hypothesis.check_mods(lab, all_lines)) if all_lines else set()
    for m in plan["mods"]:
        m["lidas"] = [l for l in m["linhas"] if l not in unread]
        m["nao_lidas"] = [l for l in m["linhas"] if l in unread]
    pick = {"k": None}
    pieces = plan["supports"] + plan["itens"] + plan["mods"]
    core = core_item(index(), skill)
    metas, rest_cfg = core_setup(state)
    core_cfg = {**produced_config(core), **rest_cfg}
    cls = class_for(lab, cls, ascendancy)
    run = flow_runner(lab, skill, cls, level, weapon, hyp_mods, pick, base_config=core_cfg, metas=metas,
                      ascendancy=ascendancy)  # a 1ª chamada fixa skill e parte
    base = run([])
    hit_cfg = {k: v for k, v in hit_ailment_config(core, base).items() if k not in core_cfg}
    if hit_cfg:
        core_cfg.update(hit_cfg)  # o mesmo dict que o flow_runner lê: vale nas medições seguintes
        base = run([])
    flow_cfg = sorted({k for x in [core_cfg, *[p.get("config") or {} for p in pieces]] for k in x})

    full = run(pieces)
    # sem velocidade de uso (gatilho, hazard) o PoB mostra média por uso: CombinedAvg = hit + o dano inteiro de um ailment
    # (o CombinedDPS dessas skills é só o hit); com velocidade, DPS combinado (hit + ailments por segundo)
    per_use = not (full.get("Speed") or 0)
    metric = "CombinedAvg" if per_use else "CombinedDPS"
    if not (full.get(metric) or base.get(metric)):
        metric = "AverageDamage"
    val = lambda row: round(row.get(metric) or 0, 1)
    pct = lambda a, b: round((a / b - 1) * 100, 1) if b else None
    how = {**{x["id"]: "support" for x in plan["supports"]}, **{x["id"]: f"equipado ({x['slot']})" for x in plan["itens"]},
           **{x["id"]: "linhas de mod" for x in plan["mods"]}}
    contrib = []
    for x in pieces:
        without = run([y for y in pieces if y is not x])
        contrib.append({"id": x["id"], "nome": x["nome"], "como": how[x["id"]], "sem_ele": val(without),
                        "soma_pct": pct(val(full), val(without)), "efeitos": _side(without, full, metric),
                        **({"nao_lidas": x["nao_lidas"]} if x.get("nao_lidas") else {})})
    warn = []
    if len(plan["supports"]) > MAX_SUPPORTS:
        warn.append(f"{len(plan['supports'])} supports no grupo: a gem aceita no máximo {MAX_SUPPORTS} (fim de jogo); "
                    "o número está acima do possível")
    if unread:
        warn.append(f"{len(unread)} linha(s) que o PoB não lê ficaram fora: o que elas fazem não está no número")
    for it in plan["itens"]:
        if it["slot"] == "Weapon 1" and it["arquivo"] != family.casefold() and val(full) == 0:
            warn.append(f"{it['nome']} é {it['base']}: com ela a skill ({family}) pode não ser usável")
    act, prt = pick["k"] or (1, 0)
    return {"data": date.today().isoformat(), "nivel": level, "metrica": metric,
            "medido_em": (f"{skill} por {', '.join(metas)} (parte {prt + 1})" if metas else
                          f"{_active_name(skill, act)} (skill {act} da gema, parte {prt + 1})"),
            "metrica_nome": {"CombinedAvg": "dano por uso: um hit + o dano inteiro dos ailments que ele aplica",
                             "CombinedDPS": "DPS combinado: hit + ailments por segundo"}.get(metric, "dano médio de um hit"),
            "por_uso": per_use, "base": val(base), "fluxo": val(full), "ganho_pct": pct(val(full), val(base)),
            "ehp": [round(base.get("TotalEHP") or 0), round(full.get("TotalEHP") or 0)],
            "efeitos": _side(base, full, metric),
            "por_vetor": sorted(contrib, key=lambda c: -(c["soma_pct"] or 0)), "fora": plan["fora"],
            "descartados": plan["descartados"], "assinatura": plan["assinatura"], "avisos": warn, "config": flow_cfg,
            "condicoes": f"PoB, {cls}{' ' + ascendancy if ascendancy else ''} L{level}"
                         + (f", {skill} por {', '.join(metas)} (gema L{glevel})" if metas else "") + f", arma branca {weapon or 'nenhuma'} (um unique de arma toma o lugar dela), "
                         f"gem L{glevel} q0, supports L1, sem árvore nem gear (nós de ascendência só como vetor); nós, joias e augments como linhas de mod soltas "
                         "(sem caminho na árvore); inimigo normal do nível; "
                         + (f"condições ligadas só pelo que o fluxo gera ({', '.join(flow_cfg)}); " if flow_cfg else "sem condições ligadas; ")
                         + "a mesma skill e parte "
                         "em todas as medições"
                         + ("; o número é de um hit (um projétil): quantos acertam o mesmo alvo o PoB não conta aqui, "
                            "fica pendente de teste no jogo" if per_use else "")}


def record_measure(nome: str, result: dict) -> dict:
    """Guarda a medição no histórico e escreve em cada vetor o que ele somou."""
    state = load(nome)
    hist = state.setdefault("medicoes", [])
    prev = hist[-1] if hist else None
    if prev:
        before, now = set(prev.get("assinatura") or []), set(result["assinatura"])
        names = {v["id"]: v["nome"] for v in state["vetores"]}
        hyp_prev, hyp_now = (prev.get("hipotese") or {}).get("nome"), (result.get("hipotese") or {}).get("nome")
        result["mudou"] = ([f"+{names.get(i, i)}" for i in sorted(now - before)] + [f"−{names.get(i, i)}" for i in sorted(before - now)]
                           + ([f"nível {prev.get('nivel')} → {result['nivel']}"] if prev.get("nivel") != result["nivel"] else [])
                           + ([f"hipótese {hyp_prev or 'nenhuma'} → {hyp_now or 'nenhuma'}"] if hyp_prev != hyp_now else []))
        # a comparação só vale dentro da mesma métrica e do mesmo PoB (com ou sem a mesma hipótese)
        if prev.get("metrica") == result["metrica"] and prev.get("fluxo") and hyp_prev == hyp_now:
            result["desde_anterior_pct"] = round((result["fluxo"] / prev["fluxo"] - 1) * 100, 1) if prev["fluxo"] else None
    hist.append(result)
    del hist[:-HISTORY_MAX]
    by_id = {c["id"]: c for c in result["por_vetor"]}
    for v in state["vetores"]:
        c = by_id.get(v["id"])
        if c is not None:
            v["soma"] = {"pct": c["soma_pct"], "metrica": result["metrica"], "nivel": result["nivel"], "data": result["data"]}
        else:
            v.pop("soma", None)  # fora desta medição: o número antigo não vale mais
    save(state)
    return {"medicao": result, "historico": len(hist)}


def meter_status(state: dict) -> dict:
    """Se o fluxo mudou desde a última medição (o quadro mostra 'desatualizado')."""
    hist = state.get("medicoes") or []
    if not hist:
        return {"medido": False}
    try:
        sig = meter_plan(state)["assinatura"]
    except Exception:
        sig = None
    return {"medido": True, "atualizado": sig == hist[-1].get("assinatura")}
