"""Gera crates/calc-items/tests/ranges.json: o que `itemLib.applyRange` (Modules/ItemTools.lua) do PoB instalado
devolve para linhas de mod com faixa `(a-b)`, em vários pontos da faixa e com multiplicadores (catalisador,
magnitude, corrupção). `cargo test -p calc-items` compara o porte (`range.rs`) com isso, texto por texto.

Linhas: todas as de `gamedata/<versão>/items.json` (mods, implícitos, runas), de `Data/Uniques/**/*.lua` do PoB e
dos itens de `oracle/builds/reais/*.xml`. Cada linha com faixa recebe dois pontos fixos (escolhidos pelo texto);
linhas sem faixa entram só com multiplicador. Uso: python calc/tools/items/make_range_fixtures.py
"""
from __future__ import annotations

import json
import re
import sys
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
sys.path.insert(0, str(HERE))
import pob_oracle  # noqa: E402

RANGE = re.compile(r"\(-?\d+\.?\d*--?\d+\.?\d*\)")
TAGS = re.compile(r"\{[^}]*\}")
# (range, valueScalar, baseValueScalar)
COMBOS = [(0, None, None), (0.5, None, None), (1, None, None), (0.37, None, None), (0.866667, 1.1, None), (0.4, 1.2, None),
          (0.5, None, 1.3), (0.25, 1.25, 0.8), (0.105263, None, None), (0.75, 1.15, None), (1, 2, None), (0.62, 0.9, None)]
FIXED = [(1, 1.1, None), (1, 1.2, None), (1, None, 1.3), (0.5, 1.25, 0.8)]


def strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, list):
        for x in node:
            yield from strings(x)
    elif isinstance(node, dict):
        for x in node.values():
            yield from strings(x)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    pob = Path(pob_oracle.engine_config()["pob_src_path"])
    lines: set[str] = set()
    items = json.loads((CALC / "gamedata" / "1.0" / "items.json").read_text(encoding="utf-8"))
    for s in strings(items):
        for part in s.split("\n"):
            lines.add(part)
        if "\n" in s:
            lines.add(s.replace("\n", " "))
    for f in sorted((pob / "Data" / "Uniques").rglob("*.lua")):
        for raw in f.read_text(encoding="utf-8").splitlines():
            lines.add(raw.strip())
    fixed: set[str] = set()
    for f in sorted((CALC / "oracle" / "builds" / "reais").glob("*.xml")):
        for raw in f.read_text(encoding="utf-8").splitlines():
            raw = raw.strip().replace("&apos;", "'")
            if raw.startswith("{"):
                lines.add(raw)
                fixed.add(TAGS.sub("", raw))
    ranged = sorted({TAGS.sub("", l).strip() for l in lines if RANGE.search(l)})
    ranged = [l for l in ranged if l and len(l) < 300 and not l.startswith(("Prefix:", "Suffix:", "--"))]
    fixed_lines = sorted(l for l in fixed if l and not RANGE.search(l) and re.search(r"\d", l) and ":" not in l)
    asks = []
    for line in ranged:
        h = zlib.crc32(line.encode("utf-8"))
        for k in (h % len(COMBOS), (h // 13 + 5) % len(COMBOS)):
            r, s, b = COMBOS[k]
            asks.append({"line": line, "range": r, "scalar": s, "base": b})
    for line in fixed_lines:
        h = zlib.crc32(line.encode("utf-8"))
        r, s, b = FIXED[h % len(FIXED)]
        asks.append({"line": line, "range": r, "scalar": s, "base": b})
    seen, unique = set(), []
    for a in asks:
        key = json.dumps(a, sort_keys=True)
        if key not in seen:
            seen.add(key)
            unique.append(a)
    answers = pob_oracle.ask(ranges=unique)["ranges"]
    out = []
    errors = 0
    for a, r in zip(unique, answers):
        if "error" in r:
            errors += 1
            continue
        out.append([a["line"], a["range"], a["scalar"], a["base"], r["line"], r["zero"]])
    path = CALC / "crates" / "calc-items" / "tests" / "ranges.json"
    path.write_text(json.dumps({"source": f"PoB {pob.parent.name}, itemLib.applyRange (Modules/ItemTools.lua) via tools/items/pob_oracle.lua",
                                "format": "[linha, range, valueScalar, baseValueScalar, linha que o PoB devolve, isZeroValueLine]",
                                "cases": out}, ensure_ascii=False, indent=None, separators=(",", ":")).replace("],[", "],\n[") + "\n", encoding="utf-8")
    print(f"{path.relative_to(CALC)}: {len(out)} casos ({len(ranged)} linhas com faixa, {len(fixed_lines)} sem); {errors} erros do PoB (fora)")


if __name__ == "__main__":
    main()
