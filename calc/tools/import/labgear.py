"""Itens para as builds montadas no laboratório (`make_endgame_builds.py`): nada é digitado à mão.

- `rare(...)`: item raro de uma base de `gamedata/1.0/items.json`, com afixos do próprio arquivo (domínio `Item` ou
  `Jewel`): para cada pedido (expressão regular sobre o texto do afixo) entra o tier de maior nível que a base pode
  rolar (`weights`, a primeira tag do afixo que a base tem, peso > 0) com nível <= item level; no máximo 3 prefixos e
  3 sufixos (joia: 2 e 2), um por grupo. Cada faixa `(a-b)` fica no valor máximo `b`: é um roll que o jogo aceita.
- `unique(...)`: o texto do unique em `Data/Uniques/*.lua` do PoB, na versão e variante atuais, faixas no máximo,
  sem as marcas `{tags:}`, `{version:}` e `{variant:}`: fica como o item copiado do jogo.
Pedido sem afixo possível é erro (a build não é gravada com item pela metade).
"""
from __future__ import annotations

import json
import re
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
RANGE = re.compile(r"\((-?[\d.]+)-(-?[\d.]+)\)")

_items = None
_uniques = None


def items() -> dict:
    global _items
    if _items is None:
        _items = json.loads((CALC / "gamedata" / "1.0" / "items.json").read_text(encoding="utf-8"))
    return _items


def top(line: str) -> str:
    """Cada faixa `(a-b)` no valor `b` (o fim da faixa como o jogo a escreve)."""
    return RANGE.sub(lambda m: m.group(2), line)


def base_named(name: str) -> dict:
    named = [b for b in items()["bases"].values() if b["name"] == name]
    found = [b for b in named if not b.get("hidden")] or named   # base escondida no PoB (liga, unique): vale assim mesmo
    if not found:
        raise SystemExit(f"labgear: base desconhecida: {name}")
    return found[0]


def can_roll(mod: dict, tags: set) -> bool:
    for tag, weight in mod.get("weights", []):
        if tag in tags:
            return weight > 0
    return False


def affixes(base: dict, wants: list[str], ilvl: int, domain: str, per_kind: int) -> list[str]:
    tags = set(base["tags"])
    pool = [m for m in items()["mods"].values()
            if m["domain"] == domain and m.get("kind") in ("Prefix", "Suffix") and m["level"] <= ilvl and can_roll(m, tags)]
    used_groups, count, lines = set(), {"Prefix": 0, "Suffix": 0}, []
    for want in wants:
        rx = re.compile(want, re.I)
        cands = [m for m in pool if rx.search(" / ".join(top(l) for l in m["lines"])) and m["group"] not in used_groups and count[m["kind"]] < per_kind]
        if not cands:
            raise SystemExit(f"labgear: {base['name']}: nenhum afixo possível para /{want}/ (ilvl {ilvl}, {count})")
        best = max(cands, key=lambda m: (m["level"], m["id"]))
        used_groups.add(best["group"])
        count[best["kind"]] += 1
        lines += [top(l) for l in best["lines"]]
    return lines


def rare(name: str, base_name: str, wants: list[str], ilvl: int = 82, runes: list[str] = (), quality: int | None = 20,
         radius: str | None = None) -> str:
    base = base_named(base_name)
    jewel = base["type"] == "Jewel"
    out = ["Rarity: RARE", name, base_name, f"Item Level: {ilvl}"]
    if quality is not None and (base.get("weapon") or base.get("armour")):
        out.append(f"Quality: {quality}")
    if runes:
        limit = base.get("socket_limit") or 0
        if len(runes) > limit:
            raise SystemExit(f"labgear: {base_name} tem {limit} encaixes, pedidos {len(runes)}")
        for r in runes:
            if r not in items()["runes"]:
                raise SystemExit(f"labgear: runa desconhecida: {r}")
        out.append("Sockets: " + " ".join("S" for _ in runes))
        out += [f"Rune: {r}" for r in runes]
    if radius:
        out.append(f"Radius: {radius}")
    implicit = [top(l) for l in base.get("implicit") or []]
    out.append(f"Implicits: {len(implicit)}")
    out += implicit
    out += affixes(base, wants, ilvl, "Jewel" if jewel else "Item", 2 if jewel else 3)
    return "\n".join(out)


def plain(base_name: str, rarity: str = "NORMAL") -> str:
    """Item sem afixos (frasco, charm): a base e os implícitos dela."""
    base = base_named(base_name)
    implicit = [top(l) for l in base.get("implicit") or []]
    return "\n".join([f"Rarity: {rarity}", base_name, f"Implicits: {len(implicit)}"] + implicit)


def unique_entries() -> dict:
    global _uniques
    if _uniques is None:
        cfg = json.loads((FINDER / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
        _uniques = {}
        for path in sorted((Path(cfg["pob_src_path"]) / "Data" / "Uniques").glob("*.lua")):
            for entry in re.findall(r"\[\[\n(.*?)\]\]", path.read_text(encoding="utf-8"), re.S):
                lines = entry.strip("\n").split("\n")
                base = re.sub(r"^\{[^}]*\}", "", lines[1]) if len(lines) > 1 else ""
                _uniques.setdefault((lines[0], base), lines)
                _uniques.setdefault((lines[0], None), lines)
    return _uniques


def unique(name: str, base_name: str | None = None, runes: list[str] = (), ilvl: int = 82) -> str:
    """O unique como sai do jogo: versão atual, variante escolhida pelo PoB (`Selected Variant`, senão a última)."""
    lines = unique_entries().get((name, base_name))
    if lines is None:
        raise SystemExit(f"labgear: unique desconhecido: {name} ({base_name})")
    versions = [l for l in lines if l.startswith("Version: ")]
    variants = [l for l in lines if l.startswith("Variant: ")]
    selected = next((int(l.split(": ")[1]) for l in lines if l.startswith("Selected Variant: ")), len(variants))
    groups = {}
    for l in lines:
        m = re.match(r"Selected Variant Group: (\d+)=(\d+)", l)
        if m:
            groups[m.group(1)] = int(m.group(2))
    head, implicit, body = [], [], []
    base = None
    pending = 0   # linhas de mod que ainda são implícitas: o PoB conta as N linhas seguintes, de qualquer versão
    header = re.compile(r"(Source|Version|Variant|Selected Variant|Selected Variant Group|League|Upgrade|Has Alt Variant[^:]*|"
                        r"Selected Alt Variant[^:]*|LevelReq|Sockets|Rune|Item Level|Quality): ?|Requires Level")
    for raw in lines[1:]:
        marks = dict(re.findall(r"\{(\w+):([^}]*)\}", raw))
        text = re.sub(r"^(\{[^}]*\})+", "", raw)
        keep = True
        if "version" in marks and versions and str(len(versions)) not in marks["version"].split(","):
            keep = False
        if "variant" in marks and variants and str(groups.get(marks.get("group", ""), selected)) not in marks["variant"].split(","):
            keep = False
        if header.match(text):
            continue
        if base is None:
            if keep:
                base = text
            continue
        m = re.match(r"Implicits: (\d+)", text)
        if m:
            pending = int(m.group(1))
            continue
        if re.match(r"(Limited to|Radius): ", text):
            head.append(text)
            continue
        was_implicit, pending = pending > 0, max(pending - 1, 0)
        if keep:
            (implicit if was_implicit else body).append(top(text))
    if base_name and base != base_name:
        raise SystemExit(f"labgear: {name}: base {base}, pedida {base_name}")
    info = base_named(base)
    out = ["Rarity: UNIQUE", name, base, f"Item Level: {ilvl}"]
    if info.get("weapon") or info.get("armour"):
        out.append("Quality: 20")
    if runes:
        limit = info.get("socket_limit") or 0
        if len(runes) > limit:
            raise SystemExit(f"labgear: {base} tem {limit} encaixes, pedidos {len(runes)}")
        out.append("Sockets: " + " ".join("S" for _ in runes))
        out += [f"Rune: {r}" for r in runes]
    return "\n".join(out + head + [f"Implicits: {len(implicit)}"] + implicit + body)
