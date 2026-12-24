"""Gera data/craft.json da aba Craft (fora do git): bases com as tags, mods que rolam em item e as essences.

Uso (na raiz do Finder): python calc/ui/modules/craft/build_craft.py

- bases e mods: calc/gamedata/<versão>/items.json. O peso de cada tag é só 0 ou 1 (pode ou não pode cair).
- essences: Data/Essence.lua do PoB instalado (data/pob/engine_config.json). Sem o PoB, a aba fica sem essa seção.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[2]
DOMAINS = ("Item", "Jewel", "Flask", "Charm", "Desecrated", "Bloodmarked")


def row(m):
    out = {"i": m["id"], "k": m.get("kind"), "g": m["group"], "l": m["level"], "t": m["lines"], "w": m.get("weights") or [], "a": m["affix"], "d": m["domain"]}
    if m.get("tags"):
        out["x"] = m["tags"]
    return out


def essences(by_id):
    cfg = CALC.parent / "data" / "pob" / "engine_config.json"
    try:
        text = (Path(json.loads(cfg.read_text(encoding="utf-8"))["pob_src_path"]) / "Data" / "Essence.lua").read_text(encoding="utf-8")
    except (OSError, KeyError, ValueError) as e:
        print(f"sem essences: {e}", file=sys.stderr)
        return [], {}
    out, used, lost = [], {}, set()
    for e in re.finditer(r'name = "([^"]*)", type = "([^"]*)", tierLevel = (\d+), mods = \{(.*?)\}, \}', text):
        mods = {}
        for kind, mod in re.findall(r'\["([^"]+)"\] = "([^"]+)"', e[4]):
            if mod not in by_id:
                lost.add(mod)
                continue
            mods[kind] = mod
            used[mod] = row(by_id[mod])
        if mods:
            out.append({"n": e[1], "t": e[2], "l": int(e[3]), "m": mods})
    if lost:
        print(f"mods de essence que os dados não têm: {', '.join(sorted(lost))}", file=sys.stderr)
    return out, used


def main():
    version = sys.argv[1] if len(sys.argv) > 1 else sorted(p.name for p in (CALC / "gamedata").iterdir() if (p / "items.json").exists())[-1]
    src = json.loads((CALC / "gamedata" / version / "items.json").read_text(encoding="utf-8"))
    by_id = {}
    for m in src["mods"].values():
        if m["id"] not in by_id or m["domain"] == "Item":
            by_id[m["id"]] = m
    ess, used = essences(by_id)
    mods = [row(m) for m in src["mods"].values() if m["domain"] in DOMAINS and m.get("kind") in ("Prefix", "Suffix") and any(w for _, w in m.get("weights") or [])]
    data = {"version": version, "bases": {k: b["tags"] for k, b in src["bases"].items()}, "mods": mods, "essences": ess, "essenceMods": used}
    (HERE / "data").mkdir(exist_ok=True)
    path = HERE / "data" / "craft.json"
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{path.name}: {len(data['bases'])} bases, {len(mods)} mods, {len(ess)} essences, {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
