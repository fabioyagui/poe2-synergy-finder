"""Junta em ui/licenses.txt as licenças do que a página leva junto: Path of Building e os crates do motor.

Uso: python ui/tools/build_licenses.py [LICENSE.md do PoB]   (sem argumento, usa o PoB configurado no Finder)
Rodar de novo quando mudar uma dependência do calc-wasm.
"""
import json
import subprocess
import sys
from pathlib import Path

UI = Path(__file__).resolve().parents[1]
CALC = UI.parent
RULE = "=" * 78


def pob_licence():
    """O trecho do próprio PoB: do título dele até o começo da licença seguinte."""
    if len(sys.argv) > 1:
        path = Path(sys.argv[1])
    else:
        path = Path(json.loads((CALC.parent / "data/pob/engine_config.json").read_text(encoding="utf-8"))["pob_src_path"]).parent / "LICENSE.md"
    text = path.read_text(encoding="utf-8")
    start = text.index("Copyright (c) 2016 David Gowor")
    return text[start:text.index("*****", start)].strip()


def crates():
    meta = json.loads(subprocess.run(
        ["cargo", "metadata", "--format-version", "1", "--locked", "--filter-platform", "wasm32-unknown-unknown"],
        cwd=CALC, capture_output=True, check=True, encoding="utf-8").stdout)
    package = {p["id"]: p for p in meta["packages"]}
    node = {n["id"]: n for n in meta["resolve"]["nodes"]}
    todo, seen = [i for i, p in package.items() if p["name"] == "calc-wasm"], set()
    while todo:
        at = todo.pop()
        if at in seen:
            continue
        seen.add(at)
        todo += [d["pkg"] for d in node[at]["deps"] if any(k["kind"] is None for k in d["dep_kinds"])]
    return sorted((package[i] for i in seen if package[i]["source"]), key=lambda p: p["name"])


def main():
    out = ["Licenses of the third-party work included in this page.", "", RULE,
           "Path of Building Community (calculation rules ported to Rust; exported game data tables)",
           "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2", RULE, "", pob_licence(), ""]
    for p in crates():
        folder = Path(p["manifest_path"]).parent
        names = sorted(f for f in folder.iterdir() if f.is_file() and f.name.upper().startswith(("LICENSE", "LICENCE", "COPYING", "UNLICENSE")))
        # Dupla licença: basta uma. A MIT, quando existe; mais a da Unicode, que se soma a ela.
        chosen = [f for f in names if "MIT" in f.name.upper()] or names[:1]
        chosen += [f for f in names if "UNICODE" in f.name.upper()]
        if not chosen:
            sys.exit(f"{p['name']}: sem arquivo de licença em {folder}")
        out += [RULE, f"{p['name']} {p['version']} ({p['license']})", p["repository"] or "", RULE, ""]
        for f in chosen:
            out += [f.read_text(encoding="utf-8").strip(), ""]
    (UI / "licenses.txt").write_text("\n".join(out).replace("\r\n", "\n"), encoding="utf-8", newline="\n")
    print("licenses.txt:", len(out), "partes")


main()
