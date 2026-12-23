"""Gera calc/gamedata/<versão>/*.json a partir do PoB instalado (e, depois, do cliente do jogo).

Uso: python calc/tools/export_data.py [--pob <pasta src do PoB>] [--versao 1.0]
Nada é digitado à mão: cada arquivo grava de onde veio. Patch novo = rodar de novo.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

CALC = Path(__file__).resolve().parents[1]


def pob_src(arg: str | None) -> Path:
    if arg:
        return Path(arg)
    cfg = json.loads((CALC.parent / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    return Path(cfg["pob_src_path"])


def lua_block(text: str, start: str) -> str:
    """Conteúdo de `start = { ... }` até a chave que fecha no começo da linha."""
    i = text.index(start)
    return text[i:text.index("\n}", i)]


def character(src: Path, tree: dict) -> dict:
    misc = (src / "Data" / "Misc.lua").read_text(encoding="utf-8")
    constants = {k: float(v) for k, v in re.findall(r'\["([^"]+)"\]\s*=\s*(-?[\d.]+),', lua_block(misc, "data.characterConstants = {"))}
    setup = (src / "Modules" / "CalcSetup.lua").read_text(encoding="utf-8")
    for stat, key in (("Life", "base_life"), ("Mana", "base_mana")):
        # modDB:NewMod("Life", "BASE", life_per_level, "Base", { type = "Multiplier", var = "Level", base = 16 })
        m = re.search(rf'NewMod\("{stat}", "BASE", data\.characterConstants\["\w+"\], "Base", \{{[^}}]*base = (\d+)', setup)
        if not m:
            raise SystemExit(f"CalcSetup.lua: não achei a base de {stat}")
        constants[key] = float(m.group(1))
    classes = [{"name": c["name"], "id": c["integerId"], "base_str": c["base_str"], "base_dex": c["base_dex"],
                "base_int": c["base_int"], "ascendancies": [a["name"] for a in c.get("ascendancies", [])]}
               for c in tree["classes"]]
    perform = (src / "Modules" / "CalcPerform.lua").read_text(encoding="utf-8")
    mods = []
    for stat, attr, name, long in (("Life", "Str", "Strength", "Strength"), ("Mana", "Int", "Intelligence", "Intelligence")):
        # modDB:NewMod("Life", "BASE", output.Str * 2 * inherentAttributeMultiplier, "Strength")
        values = sorted(set(map(int, re.findall(
            rf'NewMod\("{stat}", "BASE", output\.{attr} \* (\d+) \* inherentAttributeMultiplier, "{name}"\)', perform))))
        if not values:
            raise SystemExit(f"CalcPerform.lua: não achei {stat} por {attr}")
        full = values[-1]
        # As travas do PoB (CalcPerform.lua, "Add attribute bonuses"): o módulo `attributes` liga a condição
        # de mesmo nome quando o ator tem a flag.
        off = [{"not": {"flag": f}} for f in ("NoAttributeBonuses", f"No{long}AttributeBonuses", f"No{attr}BonusTo{stat}")]
        per = {"stat": attr, "div": 1}
        doubled, halved = {"flag": "DoubledInherentAttributeBonuses"}, {"flag": "HalvesLifeFromStrength"}
        mods.append({"stat": stat, "kind": "base", "value": float(full), "per": per, "source": name, "when": off})
        mods.append({"stat": stat, "kind": "base", "value": float(full), "per": per, "source": name, "when": off + [doubled]})
        if stat == "Life" and len(values) > 1:
            # HalvesLifeFromStrength troca o valor cheio pelo menor (e o dobro acompanha).
            cut = float(values[0] - full)
            mods.append({"stat": stat, "kind": "base", "value": cut, "per": per, "source": name, "when": off + [halved]})
            mods.append({"stat": stat, "kind": "base", "value": cut, "per": per, "source": name, "when": off + [halved, doubled]})
    return {"constants": constants, "classes": sorted(classes, key=lambda c: c["id"]), "mods": mods,
            "source": {"constants": "PoB Data/Misc.lua characterConstants (Metadata/Characters/Character.ot)",
                       "base_life, base_mana": "PoB Modules/CalcSetup.lua",
                       "classes": "PoB TreeData tree.json (export da GGG)",
                       "mods": "PoB Modules/CalcPerform.lua (atributos inerentes)"}}


def passives(src: Path, versao: str) -> None:
    """Nós da árvore com os stat ids do jogo (passives.json) e o statmap.json: parte Statmap,
    `tools/statmap/build_statmap.py` (RePoE do Finder + tree.json e ModCache.lua do PoB)."""
    import sys
    sys.path.insert(0, str(CALC / "tools" / "statmap"))
    import build_statmap
    build_statmap.generate(src, None, versao)


def write(path: Path, value) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{path.relative_to(CALC)}: {path.stat().st_size} bytes")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pob")
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    src = pob_src(args.pob)
    tree_dir = src / "TreeData" / args.versao.replace(".", "_")
    tree = json.loads((tree_dir / "tree.json").read_text(encoding="utf-8"))
    out = CALC / "gamedata" / args.versao
    out.mkdir(parents=True, exist_ok=True)
    write(out / "character.json", character(src, tree))
    passives(src, args.versao)


if __name__ == "__main__":
    main()
