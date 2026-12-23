"""Cobertura das linhas de mod do conjunto de teste (`test_items.py`): cada item é vestido sozinho no motor
(`calc-cli`) e as linhas que voltam em `unmodelled` com fonte `Item:<slot>` contam como não modeladas.
O total de linhas distintas é o que o PoB monta para o item (`fixtures.json`, sem as Bonded).
Uso: python calc/tools/items/coverage.py   (depois de `cargo build --release`)
"""
from __future__ import annotations

import collections
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
sys.path.insert(0, str(HERE))
import pob_oracle  # noqa: E402
import test_items  # noqa: E402


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    items = test_items.all_items()
    names = list(items)
    answers = pob_oracle.ask(items=[{"text": items[n][1]} for n in names])["items"]
    cli = CALC / "target" / "release" / "calc-cli.exe"
    builds = [{"class": "Warrior", "level": 80, "items": [{"slot": items[n][0], "text": items[n][1]}]} for n in names]
    proc = subprocess.run([str(cli), "--data", str(CALC / "gamedata" / "1.0"), "--build", "-"], input=json.dumps(builds),
                          capture_output=True, text=True, encoding="utf-8", check=True)
    results = json.loads(proc.stdout)
    total: set[str] = set()
    missing: collections.Counter[str] = collections.Counter()
    other: collections.Counter[str] = collections.Counter()
    for n, a, r in zip(names, answers, results):
        lines = {l["line"] for l in a["lines"] if not l["bonded"]}
        total |= lines
        for u in r["unmodelled"]:
            if u["source"].startswith("Item:"):
                (missing if u["what"] in lines else other)[u["what"]] += 1
    print(f"{len(names)} itens; {len(total)} linhas de mod distintas; modeladas {len(total) - len(missing)}; não modeladas {len(missing)}")
    for line, count in missing.most_common():
        print(f"  {count}x {line}")
    if other:
        print("outros avisos de item:")
        for line, count in other.most_common():
            print(f"  {count}x {line}")


if __name__ == "__main__":
    main()
