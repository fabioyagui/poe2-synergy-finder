"""Árvore de um plano para o painel do overlay: posição, tipo e texto de cada nó, lidos do `tree.json` do PoB instalado
(camada `pob-layer` por cima, como `usage._tree`), para o guia de build desenhar a árvore completa do plano e dizer o que
cada nó dá. Só leitura; nada é medido aqui.

Posição como o PoB desenha: centro do grupo + raio da órbita na direção do índice (`orbitAnglesByOrbit`, 0 = para cima,
sentido horário). Os grupos saem do `tojson` do PoB como lista 0-based, e o `group` de cada nó é o id 1-based do export da
GGG (conferido em 2026-12-05: com `groups[group - 1]` os vizinhos ficam a menos de 500 unidades; com `groups[group]` caem a
11 000). Nós trocáveis por classe (`options[<classe>]`) mostram o nome, o texto e o ícone da opção da classe.
"""
from __future__ import annotations

import math

from src.lab import usage

# Ícones do site do Mobalytics seguem o caminho dos .dds do PoB (Art/2DArt/SkillIcons/passives/x.dds -> .../x.webp);
# o painel pede a imagem ao Finder (/api/pob/icon), que só aceita essa pasta do CDN. Uma imagem que não exista no CDN
# simplesmente não aparece (o círculo do nó fica).
ICON_PREFIX = "https://cdn.mobalytics.gg/assets/poe-2/images/game/"


def kind_of(n: dict) -> str:
    if n.get("isAscendancyStart"):
        return "asc_start"
    if n.get("classesStart"):
        return "start"
    if n.get("isKeystone"):
        return "keystone"
    if n.get("isNotable"):
        return "notable"
    if n.get("isJewelSocket"):
        return "socket"
    if n.get("isAttribute"):
        return "attribute"
    return "small"


def position(tree: dict, n: dict) -> tuple[float, float]:
    g = tree["groups"][int(n["group"]) - 1]
    c = tree["constants"]
    r = c["orbitRadii"][int(n["orbit"])]
    a = c["orbitAnglesByOrbit"][int(n["orbit"])][int(n["orbitIndex"])]
    return g["x"] + r * math.sin(a), g["y"] - r * math.cos(a)


def icon_url(path: str | None) -> str | None:
    p = str(path or "")
    if not p.lower().endswith(".dds"):
        return None
    return ICON_PREFIX + p[:-4] + ".webp"


def view(ids, cls: str = "", ascendancy: str = "", tree: dict | None = None) -> dict:
    """Nós (`nos`), ligações entre eles (`ligacoes`), o nó inicial da classe (`inicio`) e o da ascendência (`inicio_asc`)
    para os ids pedidos. Ids que não existem na árvore instalada voltam em `faltam` (guia de outra versão)."""
    t = tree if tree is not None else usage._tree("")
    nodes = t.get("nodes") or {}
    want = {int(i) for i in ids if str(i).strip()}
    start = next((int(k) for k, v in nodes.items() if cls and cls in (v.get("classesStart") or [])), None)
    asc_start = next((int(k) for k, v in nodes.items() if ascendancy and v.get("isAscendancyStart") and v.get("ascendancyName") == ascendancy), None)
    want |= {i for i in (start, asc_start) if i}
    out, missing = [], []
    for i in sorted(want):
        n = nodes.get(str(i))
        if not n or n.get("group") is None:
            missing.append(i)
            continue
        name, stats, icon = n.get("name") or "", list(n.get("stats") or []), n.get("icon")
        opt = (n.get("options") or {}).get(cls) if isinstance(n.get("options"), dict) else None
        if opt:
            name, stats, icon = opt.get("name") or name, list(opt.get("stats") or stats), opt.get("icon") or icon
        kind = kind_of(n)
        if kind == "attribute":
            name, stats = "+5 a um atributo", ["+5 to Strength, Dexterity or Intelligence (à escolha)"]
        if kind == "start":
            name = f"Início ({cls})"
        x, y = position(t, n)
        out.append({"id": i, "nome": name, "tipo": kind, "stats": stats, "x": round(x), "y": round(y),
                    "asc": n.get("ascendancyName") or "", "icone": icon_url(icon)})
    have = {o["id"] for o in out}
    edges = []
    for o in out:
        for c in nodes[str(o["id"])].get("connections") or []:
            j = int(c.get("id") or 0)
            if j in have and j != o["id"]:
                edges.append([o["id"], j])
    return {"ok": True, "nos": out, "ligacoes": edges, "inicio": start, "inicio_asc": asc_start, "faltam": missing}


def full(tree: dict | None = None) -> dict:
    """A árvore inteira, compacta, para o painel desenhar o fundo por onde o plano passa: nós com posição (`x`, `y`), tipo
    (`t`: s pequeno, a atributo, n notável, k keystone, j encaixe, c início de classe), nome (`n`) e texto (`s`), e as
    ligações. Nós de ascendência ficam de fora (desenhados à parte); nós trocáveis levam o nome base (o plano traz a opção da
    classe por `view`)."""
    t = tree if tree is not None else usage._tree("")
    nodes = t.get("nodes") or {}
    letter = {"start": "c", "keystone": "k", "notable": "n", "socket": "j", "attribute": "a", "small": "s"}
    out, have = [], set()
    for k, n in nodes.items():
        if n.get("group") is None or n.get("ascendancyName") or n.get("isAscendancyStart") or n.get("isMultipleChoiceOption"):
            continue
        try:
            x, y = position(t, n)
        except (IndexError, KeyError, TypeError):
            continue
        kind = kind_of(n)
        row = {"id": int(k), "x": round(x), "y": round(y), "t": letter.get(kind, "s"), "n": n.get("name") or ""}
        if kind == "attribute":
            row["n"] = "+5 a um atributo"
        elif n.get("stats"):
            row["s"] = list(n["stats"])
        if kind == "start":
            row["n"] = " / ".join(n.get("classesStart") or [])
        out.append(row)
        have.add(int(k))
    edges = []
    for row in out:
        for c in nodes[str(row["id"])].get("connections") or []:
            j = int(c.get("id") or 0)
            if j in have and j != row["id"]:
                edges.append([row["id"], j])
    xs = [r["x"] for r in out] or [0]
    ys = [r["y"] for r in out] or [0]
    return {"ok": True, "nos": out, "ligacoes": edges, "limites": [min(xs), min(ys), max(xs), max(ys)]}
