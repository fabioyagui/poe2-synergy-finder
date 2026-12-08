"""Camada "notas de patch" sobre o mapa de economia e o explorador do Brainstorm.

Entre as notas de um patch e os dados novos (RePoE, PoB), o Finder só conhece a versão anterior. Esta camada lê o texto
das notas (`data/patch/notas/<id>-*.md`, baixado pelo vigia) e extrai, por regra, as peças que têm texto:

- alteradas: skill, support, nó de ascendência, keystone e unique já existentes ("X: Now has ...", "The X Ascendancy
  Passive Skill now ...", "Reworked Unique item: X" com os sub-itens, "The X Keystone ... has been reworked");
- novas com texto: keystones ("Added a new Keystone Passive Skill ...: X. This grants ..."), e o que vier no arquivo
  manual (`data/patch/camada/<versao>-manual.json`: nós das ascendências novas lidos das imagens, recursos novos do
  léxico), sempre marcado como hipótese;
- novas só com nome (skills, supports, uniques, ascendências): ficam listadas em `sem_texto`; não entram no mapa;
- removidas ("Can no longer be obtained", "has been removed"): saem do mapa.

O resultado vai para `data/patch/camada/<versao>.json`. Com `ativa: true`, `economy.current_map()` aplica a camada:
registros alterados ganham as linhas novas (as antigas ficam, podem estar velhas: `camada.muda = "alterado"`), os
novos entram com id `patch:<versao>:<slug>` e os removidos saem; o explorador do Brainstorm mostra a origem
"notas <versao> (hipótese)". Nada aqui é medido: o PoB continua na versão anterior e não simula peça nova. Quando o
RePoE e o PoB novos chegarem, `desativar` a camada e conferir cada peça contra os dados (`lab patch_diff`).

Uso: `python -m src.patch_layer build c683 --versao 1.0.0` | `status` | `ativar 1.0.0` | `desativar 1.0.0`.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NOTAS = ROOT / "data" / "patch" / "notas"
CAMADA = ROOT / "data" / "patch" / "camada"

# seção das notas -> tipo do registro (para "- Nome: texto")
SECAO_KIND = {
    "Skill Changes": "SKILL", "Spirit Skill Changes": "SKILL", "Item Skill Changes": "SKILL",
    "Support Gem Changes": "SUPPORT", "Unique Items": "UNIQUE", "Ascendancy Changes": "ASCENDANCY_NODE",
    "Passive Skill Tree Changes": "KEYSTONE", "Player Changes": "RULE", "Item Changes": "ITEM_RULE",
}
PULAR_SECOES = ("Bug Fixes", "Microtransaction", "User Interface", "New Platforms", "Quest Changes",
                "Conquerors of Wraeclast League", "The Complete Six-Act Campaign")
_PREVIOUSLY = re.compile(r"\s*\((?:previously|from|was|were)[^()]*\)", re.I)
_NOVO = re.compile(r"^New (?P<tipo>Lineage Support|Support|Skill|Unique item|Ascendancy|Socketable|Keystone Passive Skill): (?:The )?(?P<nome>.+?)\.?$", re.I)
_REWORK_UNIQUE = re.compile(r"^Reworked Unique item: (?P<nome>.+?)\.?$", re.I)
_UNIQUE_LINE = re.compile(r"^(?P<nome>[A-Z][\w' ,\-]{2,50}?)(?: Unique item)?: (?P<texto>(?:Now|No longer|Is now|Can now|Has been|Its|The) .+)$")
_ASC_NODE = re.compile(r"^The (?P<nome>.+?) Ascendancy Passive Skill (?P<texto>(?:now|no longer|has been|is now|can now|also|was) .+)$", re.I)
_ASC_GRANTED = re.compile(r"^The (?P<skill>.+?) Skill granted by (?:the )?(?P<nome>.+?) Ascendancy Passive Skill (?P<texto>.+)$", re.I)
_KEYSTONE_NOVO = re.compile(r"^Added a new Keystone Passive Skill[^:]*: (?P<nome>[^.]+)\. This (?:grants|provides) (?P<texto>.+)$", re.I)
_KEYSTONE_REWORK = re.compile(r"^The (?P<nome>.+?) Keystone Passive Skill has been reworked[^:]*:\s*(?P<texto>.+)$", re.I)
_NOME_DOIS_PONTOS = re.compile(r"^(?P<nome>[A-Z][\w' \-]{1,60}?(?: [IVX]+)?): (?P<texto>.+)$")
_REMOVIDO_PECA = re.compile(r"^(?P<nome>[A-Z][\w' ,\-]{1,60}?): Can no longer be obtained\b", re.I)
_REMOVIDO_ASC = re.compile(r"^The (?P<nome>.+?) Ascendancy Passive Skills? (?:has|have) been removed\b", re.I)
_REGRA = re.compile(r"^(?:The )?(?P<nome>[A-Z][\w' \-]{2,40}?) (?:now|is now|are now|has been|have been|can now|no longer|will now)\b")


def slug(t: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")[:60]


_NUMERAIS = re.compile(r"^(?P<base>.+?)\s+(?P<nums>[IVX]+(?:(?:,\s*|,?\s+and\s+)[IVX]+)+)$")
RULE_RUIDO = {"you", "adjustments", "rebalanced", "a number of changes", "the wording for close range"}


def _nomes(nome: str) -> list[str]:
    """'Upwelling I and II' -> ['Upwelling I', 'Upwelling II']; outro nome volta inteiro."""
    m = _NUMERAIS.match(nome.strip())
    if not m:
        return [nome.strip()]
    return [f"{m.group('base')} {n}" for n in re.split(r",\s*|,?\s+and\s+", m.group("nums"))]


_PREFIXO_NOTA = re.compile(r"^(?:it |this skill |also )?(?:now|still) (?:grants|has|gains|provides) (?=\S)", re.I)


def _limpar(texto: str) -> str:
    """Tira o valor antigo ("previously ...") e o prefixo de prosa da nota ("now grants ") para a linha virar texto de
    peça: o leitor de verbos não cria aresta do número velho e o PoB consegue ler a linha como mod."""
    texto = _PREVIOUSLY.sub("", texto).strip()
    limpo = _PREFIXO_NOTA.sub("", texto)
    return (limpo[:1].upper() + limpo[1:]) if limpo != texto else texto


def _registro(versao: str, kind: str, nome: str, linhas: list[str], muda: str, secao: str, n: int, url: str,
              ascendancy: str = "", owner: str = "", tags: list[str] | None = None) -> dict:
    linhas = [_limpar(l) for l in linhas if l.strip()]
    return {"id": f"patch:{versao}:{slug(nome)}", "kind": kind, "name": nome.strip(), "owner": owner or ascendancy,
            "ascendancy": ascendancy, "tags": tags or [], "lines": linhas, "originals": list(linhas),
            "source": f"patch_notes {versao}", "estado": "hipotese", "degrau": None,
            "camada": {"versao": versao, "muda": muda, "secao": secao, "linha": n, "url": url}}


def extrair(texto_md: str, versao: str, url: str = "") -> dict:
    """Lê o markdown das notas e devolve {registros, sem_texto, removidos, ignorados}."""
    linhas = texto_md.splitlines()
    registros, sem_texto, removidos = [], [], []
    secao, sub, kind_secao = "", "", None
    i = 0
    while i < len(linhas):
        raw = linhas[i]
        n = i + 1
        i += 1
        h = re.match(r"^(#{2,3}) (.*)$", raw)
        if h:
            if h.group(1) == "##":
                secao, sub = h.group(2).strip(), ""
                kind_secao = next((k for s, k in SECAO_KIND.items() if secao.startswith(s)), None)
            else:
                sub = h.group(2).strip()
                k = next((k for s, k in SECAO_KIND.items() if sub.startswith(s) or sub.endswith(s)), None)
                if k:
                    kind_secao = k
                elif secao.startswith("Skill Changes"):
                    kind_secao = "SKILL"
            continue
        if not raw.startswith("- ") or any(secao.startswith(p) for p in PULAR_SECOES):
            continue
        texto = raw[2:].strip()
        asc = sub if secao.startswith("Ascendancy") else ""
        m = _NOVO.match(texto)
        if m:
            tipo, nome = m.group("tipo"), m.group("nome").strip()
            kind = {"lineage support": "SUPPORT", "support": "SUPPORT", "skill": "SKILL", "unique item": "UNIQUE",
                    "ascendancy": "ASCENDANCY", "socketable": "AUGMENT", "keystone passive skill": "KEYSTONE"}[tipo.lower()]
            sem_texto.append({"kind": kind, "name": nome, "secao": sub or secao, "linha": n,
                              "tags": ["lineage"] if tipo.lower() == "lineage support" else []})
            continue
        m = _REWORK_UNIQUE.match(texto)
        if m:
            subs = []
            while i < len(linhas) and linhas[i].startswith("  - "):
                subs.append(linhas[i][4:].strip())
                i += 1
            registros.append(_registro(versao, "UNIQUE", m.group("nome"), subs, "alterado", secao, n, url))
            continue
        m = _REMOVIDO_PECA.match(texto) or _REMOVIDO_ASC.match(texto)
        if m:
            kind = "ASCENDANCY_NODE" if m.re is _REMOVIDO_ASC else (kind_secao or "RULE")
            partes = re.split(r",\s*|,?\s+and\s+", m.group("nome")) if kind == "ASCENDANCY_NODE" else [m.group("nome")]
            for nome in (nm for parte in partes for nm in _nomes(parte)):
                removidos.append({"kind": kind, "name": nome, "secao": sub or secao, "linha": n, "texto": texto})
            continue
        m = _KEYSTONE_NOVO.match(texto)
        if m:
            registros.append(_registro(versao, "KEYSTONE", m.group("nome"), [m.group("texto")], "novo", secao, n, url))
            continue
        m = _KEYSTONE_REWORK.match(texto)
        if m:
            partes = [p.strip().strip('"') for p in re.split(r'",?\s*(?:and\s*)?"', m.group("texto")) if p.strip().strip('"')]
            registros.append(_registro(versao, "KEYSTONE", m.group("nome"), partes, "alterado", secao, n, url))
            continue
        if secao.startswith("Ascendancy"):
            m = _ASC_GRANTED.match(texto)
            if m:
                registros.append(_registro(versao, "ASCENDANCY_NODE", m.group("nome"), [f"{m.group('skill')} Skill {m.group('texto')}"],
                                           "alterado", secao, n, url, ascendancy=asc))
                continue
            m = _ASC_NODE.match(texto)
            if m:
                registros.append(_registro(versao, "ASCENDANCY_NODE", m.group("nome"), [m.group("texto")], "alterado", secao, n, url, ascendancy=asc))
                continue
        if kind_secao in ("SKILL", "SUPPORT", "UNIQUE"):
            m = _NOME_DOIS_PONTOS.match(texto) if kind_secao != "UNIQUE" else _UNIQUE_LINE.match(texto)
            if m and not m.group("nome").lower().startswith(("the ", "all ", "new ", "fixed")):
                nome = re.sub(r" Support$", "", m.group("nome")) if kind_secao == "SUPPORT" else m.group("nome")
                for nm in _nomes(nome):
                    registros.append(_registro(versao, kind_secao, nm, [m.group("texto")], "alterado", sub or secao, n, url))
                continue
        if kind_secao in ("RULE", "ITEM_RULE", "KEYSTONE"):
            m = _REGRA.match(texto)
            if m and m.group("nome").strip().casefold() not in RULE_RUIDO and not m.group("nome").endswith(" can"):
                registros.append(_registro(versao, "RULE" if kind_secao == "KEYSTONE" else kind_secao, m.group("nome"), [texto], "alterado", sub or secao, n, url))
                continue
    # mesma peça citada em mais de uma linha: junta
    por_id: dict[str, dict] = {}
    for r in registros:
        if r["id"] in por_id:
            por_id[r["id"]]["lines"] += r["lines"]
            por_id[r["id"]]["originals"] += r["originals"]
        else:
            por_id[r["id"]] = r
    return {"versao": versao, "url": url, "registros": list(por_id.values()), "sem_texto": sem_texto, "removidos": removidos}


# ------------------------------------------------------------------------------------------------- arquivos

def _manual(versao: str) -> dict:
    p = CAMADA / f"{versao}-manual.json"
    if not p.exists():
        return {"registros": [], "recursos": {}}
    return json.loads(p.read_text(encoding="utf-8"))


def construir(fonte: str, versao: str, url: str = "", ativa: bool = True) -> Path:
    """`fonte` = id das notas (c683) ou caminho do .md. Escreve data/patch/camada/<versao>.json."""
    p = Path(fonte)
    if not p.exists():
        cands = sorted(NOTAS.glob(f"{fonte}-*.md"))
        if not cands:
            raise FileNotFoundError(f"notas {fonte} não encontradas em {NOTAS}")
        p = cands[0]
    texto = p.read_text(encoding="utf-8")
    if not url:
        m = re.search(r"^Fonte: (\S+)", texto, re.M)
        url = m.group(1) if m else ""
    out = extrair(texto, versao, url)
    manual = _manual(versao)
    for r in manual.get("registros", []):
        r.setdefault("id", f"patch:{versao}:{slug(r['name'])}")
        r.setdefault("originals", list(r.get("lines", [])))
        r.setdefault("source", f"patch_notes {versao} (manual)")
        r.setdefault("estado", "hipotese")
        r.setdefault("tags", [])
        r.setdefault("owner", r.get("ascendancy", ""))
        r.setdefault("ascendancy", "")
        r.setdefault("degrau", None)
        r.setdefault("camada", {"versao": versao, "muda": "novo", "secao": "manual", "linha": 0, "url": url})
        out["registros"] = [x for x in out["registros"] if x["id"] != r["id"]] + [r]
    out["recursos"] = manual.get("recursos", {})
    out["ativa"] = ativa
    out["notas"] = str(p.relative_to(ROOT)) if p.is_relative_to(ROOT) else str(p)
    CAMADA.mkdir(parents=True, exist_ok=True)
    dest = CAMADA / f"{versao}.json"
    dest.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return dest


def camadas_ativas() -> list[dict]:
    if not CAMADA.exists():
        return []
    out = []
    for p in sorted(CAMADA.glob("*.json")):
        if p.name.endswith("-manual.json"):
            continue
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            continue
        if d.get("ativa"):
            out.append(d)
    return out


def carimbo() -> str:
    """Muda quando um arquivo da camada muda: entra no stamp do cache do mapa."""
    if not CAMADA.exists():
        return ""
    return ";".join(f"{p.name}:{p.stat().st_mtime_ns}" for p in sorted(CAMADA.glob("*.json")))


_FAMILIA = {"SKILL": ("SKILL", "META"), "META": ("SKILL", "META"), "SUPPORT": ("SUPPORT",), "UNIQUE": ("UNIQUE",),
            "ASCENDANCY_NODE": ("ASCENDANCY_NODE",), "KEYSTONE": ("KEYSTONE", "NOTABLE")}


def aplicar(records: list[dict]) -> tuple[list[dict], dict]:
    """Aplica as camadas ativas: altera linhas das peças existentes, acrescenta as novas, tira as removidas."""
    camadas = camadas_ativas()
    if not camadas:
        return records, {}
    por_nome: dict[tuple[str, str], int] = {}
    for i, r in enumerate(records):
        por_nome.setdefault((r["kind"], r["name"].casefold()), i)
    saida = list(records)
    info = {"versoes": [], "alterados": 0, "novos": 0, "sem_correspondencia": [], "removidos": [], "sem_texto": 0}
    for cam in camadas:
        info["versoes"].append(cam["versao"])
        info["sem_texto"] += len(cam.get("sem_texto", []))
        for rem in cam.get("removidos", []):
            for k in _FAMILIA.get(rem["kind"], (rem["kind"],)):
                i = por_nome.get((k, rem["name"].casefold()))
                if i is not None and saida[i] is not None:
                    saida[i] = None
                    info["removidos"].append(rem["name"])
        for r in cam.get("registros", []):
            alvo = None
            for k in _FAMILIA.get(r["kind"], (r["kind"],)):
                alvo = por_nome.get((k, r["name"].casefold()))
                if alvo is not None:
                    break
            if alvo is not None and saida[alvo] is not None and r["camada"]["muda"] == "alterado":
                base = dict(saida[alvo])
                novas = [l for l in r["lines"] if l not in base["lines"]]
                base["lines"] = list(base["lines"]) + novas
                base["originals"] = list(base["originals"]) + novas
                base["camada"] = dict(r["camada"], linhas_novas=novas, source=r["source"])
                saida[alvo] = base
                info["alterados"] += 1
            else:
                novo = dict(r)
                if r["camada"]["muda"] == "alterado":
                    novo["camada"] = dict(r["camada"], sem_correspondencia=True)
                    info["sem_correspondencia"].append(r["name"])
                else:
                    info["novos"] += 1
                saida.append(novo)
    return [r for r in saida if r is not None], info


def recursos_extras() -> dict:
    out = {}
    for cam in camadas_ativas():
        out.update(cam.get("recursos") or {})
    return out


def status() -> dict:
    out = []
    for p in sorted(CAMADA.glob("*.json")) if CAMADA.exists() else []:
        if p.name.endswith("-manual.json"):
            continue
        d = json.loads(p.read_text(encoding="utf-8"))
        from collections import Counter
        c = Counter(r["kind"] + ":" + r["camada"]["muda"] for r in d["registros"])
        out.append({"versao": d["versao"], "ativa": bool(d.get("ativa")), "notas": d.get("notas"), "url": d.get("url"),
                    "titulo": d.get("titulo"), "registros": len(d["registros"]),
                    "por_tipo": dict(sorted(c.items())), "sem_texto": len(d.get("sem_texto", [])),
                    "removidos": len(d.get("removidos", [])), "recursos": sorted(d.get("recursos", {}))})
    return {"camadas": out}


def _set_ativa(versao: str, ativa: bool) -> None:
    p = CAMADA / f"{versao}.json"
    if not p.exists():
        raise ValueError(f"camada {versao} não existe em {CAMADA}")
    d = json.loads(p.read_text(encoding="utf-8"))
    d["ativa"] = ativa
    p.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    import argparse
    ap = argparse.ArgumentParser(prog="python -m src.patch_layer", description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build", help="extrai a camada das notas baixadas")
    b.add_argument("fonte", help="id das notas (c683) ou caminho do .md")
    b.add_argument("--versao", required=True)
    b.add_argument("--url", default="")
    b.add_argument("--inativa", action="store_true")
    sub.add_parser("status")
    for c in ("ativar", "desativar"):
        sub.add_parser(c).add_argument("versao")
    a = ap.parse_args(argv)
    if a.cmd == "build":
        dest = construir(a.fonte, a.versao, a.url, ativa=not a.inativa)
        print(dest)
        print(json.dumps(status(), ensure_ascii=False, indent=1))
    elif a.cmd == "status":
        print(json.dumps(status(), ensure_ascii=False, indent=1))
    else:
        _set_ativa(a.versao, a.cmd == "ativar")
        print(json.dumps(status(), ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    raise SystemExit(main())
