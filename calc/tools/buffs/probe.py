"""Sonda da parte Buffs: monta builds (formato dos casos) no PoB e no motor e mostra os campos lado a lado.

Uso: python calc/tools/buffs/probe.py <arquivo.json> [filtro de campo ...]
arquivo.json: lista de {"name", "build"} (o mesmo `build` dos casos de `oracle/cases`).
Sem filtro mostra só os campos que os dois lados têm e diferem, e os que só o PoB tem com valor não nulo.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
sys.path.insert(0, str(CALC / "oracle"))
import parity  # noqa: E402

cases = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
filters = [f.lower() for f in sys.argv[2:]]
engine = parity.run_engine(cases)
os.chdir(FINDER)
sys.path.insert(0, str(FINDER))
from src.lab import Lab  # noqa: E402

with Lab() as lab:
    for case, eng in zip(cases, engine):
        case = dict(case, fields=[])
        parity.measure_pob(lab, case)
        pob = lab.req("get_stats", {"scope": "calcs", "allScalars": True})["stats"]
        pob.pop("_meta", None)
        out = eng["output"]
        print("==", case["name"])
        for k in sorted(set(pob) | set(out)):
            p, e = pob.get(k), out.get(k)
            if isinstance(p, dict):
                continue
            if filters:
                if not any(f in k.lower() for f in filters):
                    continue
            else:
                if isinstance(p, bool) or p is None or p == 0:
                    continue
                if e is not None and isinstance(p, (int, float)) and abs(e - p) <= max(0.06, 0.005 * abs(p)):
                    continue
            print(f"  {k}: pob={p} motor={e}")
        for u in eng.get("unmodelled", []):
            print("  [unmodelled]", u.get("source"), "|", u.get("what"))
