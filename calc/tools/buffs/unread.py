"""Conta, nas builds reais, as linhas de `unmodelled` que são da parte Buffs (stats sem leitor e efeitos não aplicados).

Uso: python calc/tools/buffs/unread.py [regex]
"""
import collections
import json
import re
import subprocess
import sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
KEYS = sys.argv[1] if len(sys.argv) > 1 else (
    "Rage|Empower|HeraldOf|Shapeshift|CanArmourBreak|ArcaneSurge|WarcrySpeed|TotemPlacement|BlindEffect|Hindered|Warcry|"
    "Guard|Banner|Valour|Glory|Link|efeito ")
args = [str(CALC / "target" / "release" / "calc-cli.exe"), "--data", str(CALC / "gamedata" / "1.0")]
for f in sorted((CALC / "oracle" / "builds" / "reais").glob("*.xml")):
    args += ["--xml", str(f)]
out = json.loads(subprocess.run(args, capture_output=True, text=True, encoding="utf-8").stdout)
count, example = collections.Counter(), {}
for r in out:
    seen = set()
    for u in r.get("unmodelled", []):
        if re.search(KEYS, u["what"]):
            k = re.sub(r"\(\d+ mod.*", "", u["what"])
            if k not in seen:
                seen.add(k)
                count[k] += 1
                example[k] = u["source"] + " | " + u["what"]
for k, v in sorted(count.items(), key=lambda x: -x[1]):
    print(v, example[k][:230])
