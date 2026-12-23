"""Roda um caso da parte Buffs no motor e imprime campos e o que ficou sem modelo.

Uso: python calc/tools/buffs/run_case.py <nome do caso> [filtro de campo ...]
"""
import json
import subprocess
import sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
name, filters = sys.argv[1], [f.lower() for f in sys.argv[2:]]
for path in sorted((CALC / "oracle" / "cases").glob("*.json")):
    for case in json.loads(path.read_text(encoding="utf-8")):
        if case["name"] == name:
            cli = CALC / "target" / "release" / "calc-cli.exe"
            out = subprocess.run([str(cli), "--data", str(CALC / "gamedata" / "1.0"), "--build", "-"], input=json.dumps([case["build"]]),
                                 capture_output=True, text=True, encoding="utf-8")
            result = json.loads(out.stdout)[0]
            for key, value in result.items():
                if isinstance(value, dict):
                    for k, v in sorted(value.items()):
                        if not filters or any(f in k.lower() for f in filters):
                            print(key, k, v)
                elif key == "unmodelled" or not isinstance(value, list):
                    print(key, json.dumps(value, ensure_ascii=False, indent=1) if isinstance(value, list) else value)
