"""Sonda do PoB para a parte Ataque: monta uma build mínima no laboratório do Finder e imprime a saída.

Uso (de qualquer pasta): python calc/tools/offence/probe.py '<json>' [filtro de campo...]
json: {"class","level","skills":[[["Spark",5,0],...]],"items":[["Weapon 1","texto"]],"config":{...},"part":1,"scope":"calcs"}
"""
import json, os, sys
from pathlib import Path
FINDER = Path(__file__).resolve().parents[3]
os.chdir(FINDER); sys.path.insert(0, str(FINDER))
from src.lab import Lab
from src.lab.engine import normal

spec = json.loads(sys.argv[1]); filt = [f.lower() for f in sys.argv[2:]]
with Lab() as lab:
    lab.new_build(spec["class"], spec["level"], spec.get("ascendancy"))
    for slot, text in spec.get("items", []):
        lab.equip(slot, text if "\n" in text else normal(text))
    groups = [lab.group([tuple(g) for g in grp]) for grp in spec.get("skills", [])]
    if spec.get("config"): lab.config(spec["config"])
    if groups:
        # O bridge ignora `skillPart` em `select`; a parte (statSet) só vale fixada no XML (`select_part`).
        if spec.get("part", 1) > 1: lab.select_part(groups[spec.get("group", 1) - 1], spec["part"])
        else: lab.select(groups[spec.get("group", 1) - 1], 1)
    out = lab.req("get_stats", {"scope": spec.get("scope", "calcs"), "allScalars": True})["stats"]
    out.pop("_meta", None)
    def show(d, pre=""):
        for k in sorted(d):
            v = d[k]
            if isinstance(v, dict): show(v, pre + k + ".")
            elif not filt or any(f in (pre + k).lower() for f in filt):
                if v not in (0, False, None) or filt: print(f"{pre}{k} = {v}")
    show(out)
