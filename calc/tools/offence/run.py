"""Roda um caso de calc/oracle/cases no motor e mostra a saída e o que ficou sem modelo (parte Ataque).

Uso: python calc/tools/offence/run.py <trecho do nome do caso> [filtro de campo ...]
"""
import json
import subprocess
import sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    want, filters = sys.argv[1].lower(), [f.lower() for f in sys.argv[2:]]
    for path in sorted((CALC / "oracle" / "cases").glob("*.json")):
        loaded = json.loads(path.read_text(encoding="utf-8"))
        for case in loaded if isinstance(loaded, list) else [loaded]:
            if want not in case["name"].lower():
                continue
            proc = subprocess.run([str(CALC / "target" / "release" / "calc-cli.exe"), "--data", str(CALC / "gamedata" / "1.0"),
                                   "--build", "-"], input=json.dumps([case["build"]]), capture_output=True, text=True, encoding="utf-8")
            if proc.returncode:
                raise SystemExit(proc.stderr)
            out = json.loads(proc.stdout)[0]
            print("==", case["name"])
            for k, v in sorted(out["output"].items()):
                if not filters or any(f in k.lower() for f in filters):
                    print(f"  {k} = {v}")
            for u in out["unmodelled"]:
                print("  sem modelo:", u)


if __name__ == "__main__":
    main()
