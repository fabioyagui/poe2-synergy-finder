"""Mostra a saída do motor para um caso (campos pedidos e avisos da skill).

Uso: python calc/tools/predamage/engine_case.py <arquivo de casos.json> <parte do nome> [campo ...]
"""
import json, subprocess, sys
from pathlib import Path
CALC = Path(__file__).resolve().parents[2]
cases = [c for c in json.loads(Path(sys.argv[1]).resolve().read_text(encoding="utf-8")) if sys.argv[2] in c["name"]]
out = subprocess.run([str(CALC / "target/release/calc-cli.exe"), "--data", str(CALC / "gamedata/1.0"), "--build", "-"],
                     input=json.dumps([c["build"] for c in cases]), capture_output=True, text=True, encoding="utf-8")
for c, r in zip(cases, json.loads(out.stdout)):
    print("==", c["name"])
    fields = sys.argv[3:] or c["fields"]
    print({k: r["output"].get(k) for k in fields})
    for u in r["unmodelled"]:
        if u["source"].startswith("Skill") and "lido e" not in u["what"]:
            print("  ", u["source"], "|", u["what"])
