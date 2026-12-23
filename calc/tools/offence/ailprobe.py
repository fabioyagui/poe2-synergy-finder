"""Sonda do PoB para a parte Ailments: várias builds num processo só do laboratório do Finder.

Uso: python calc/tools/offence/ailprobe.py <arquivo.json | '<json>'> [regex de campo]
json: lista de {"name","class","level","skills":[[["Arc",5,0],...]],"items":[["Weapon 1","texto"]],"config":{...},"part":1}
Imprime os campos não nulos de `calcs` (com MainHand./OffHand.) cujo nome casa com a regex.
"""
import json, os, re, sys
from pathlib import Path
FINDER = Path(__file__).resolve().parents[3]
arg = sys.argv[1]
specs = json.loads(Path(arg).read_text(encoding="utf-8")) if os.path.exists(arg) else json.loads(arg)
os.chdir(FINDER); sys.path.insert(0, str(FINDER))
from src.lab import Lab
from src.lab.engine import normal

rx = re.compile(sys.argv[2] if len(sys.argv) > 2 else ".", re.I)
with Lab() as lab:
    for spec in specs if isinstance(specs, list) else [specs]:
        lab.new_build(spec["class"], spec["level"], spec.get("ascendancy"))
        for slot, text in spec.get("items", []):
            lab.equip(slot, text if "\n" in text else normal(text))
        groups = [lab.group([tuple(g) for g in grp]) for grp in spec.get("skills", [])]
        if spec.get("config"): lab.config(spec["config"])
        if groups:
            if spec.get("part", 1) > 1: lab.select_part(groups[spec.get("group", 1) - 1], spec["part"])
            else: lab.select(groups[spec.get("group", 1) - 1], 1)
        out = lab.req("get_stats", {"scope": "calcs", "allScalars": True})["stats"]
        out.pop("_meta", None)
        print("==", spec.get("name", ""))
        def show(d, pre=""):
            for k in sorted(d):
                v = d[k]
                if isinstance(v, dict): show(v, pre + k + ".")
                elif rx.search(pre + k) and v not in (0, False, None): print(f"  {pre}{k} = {v}")
        show(out)
