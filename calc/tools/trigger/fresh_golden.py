"""Mede cada caso de `43-gatilhos-*.json` num PoB recém-aberto (um laboratório por caso) e compara com o gabarito
guardado em `oracle/golden/`.

Uso: python calc/tools/trigger/fresh_golden.py [texto do nome]
Por quê: o `parity.py` mede vários casos no mesmo processo do PoB, e `calcs.triggers` lê a skill de origem de
`GlobalCache.cachedData` (Modules/CalcTriggers.lua, `getSourceData`), que guarda resultados por um id feito do nome
da skill, do slot e do índice do grupo. Um caso medido depois de outro pode ler o cache da build anterior. O
gabarito de um caso de gatilho só vale se for igual ao medido aqui.
"""
import json
import os
import sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
sys.path.insert(0, str(CALC / "oracle"))
import parity  # noqa: E402

only = sys.argv[1] if len(sys.argv) > 1 else ""
cases = []
for path in sorted((CALC / "oracle" / "cases").glob("43-gatilhos-*.json")):
    cases += [c for c in json.loads(path.read_text(encoding="utf-8")) if only in c["name"]]
os.chdir(FINDER)
sys.path.insert(0, str(FINDER))
from src.lab import Lab  # noqa: E402

bad = 0
for case in cases:
    with Lab() as lab:
        fresh = parity.measure_pob(lab, case)["fields"]
    path = parity.golden_path(case)
    saved = json.loads(path.read_text(encoding="utf-8"))["fields"] if path.exists() else {}
    diff = {k: (saved.get(k), v) for k, v in fresh.items() if saved.get(k) != v}
    bad += bool(diff)
    print(("DIFERE " if diff else "igual  ") + case["name"], {k: f"guardado {a} | recém-aberto {b}" for k, (a, b) in diff.items()} if diff else "")
print(f"{len(cases)} casos, {bad} com gabarito diferente do PoB recém-aberto")
