"""Roda todos os exportadores de dados, na ordem: export_data, export_skills, export_items, export_minions.

Uso: python calc/tools/export_all.py [--pob <pasta src do PoB>] [--versao 1.0]
Patch novo = rodar isto de novo. (statmap.json e monster.json têm os seus próprios scripts, de outras partes.)
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# minions por último: ele confere as skills dos minions contra o skills.json recém-gerado.
SCRIPTS = ["export_data.py", "export_skills.py", "export_items.py", "export_minions.py"]

if __name__ == "__main__":
    for script in SCRIPTS:
        print(f"== {script}", flush=True)
        done = subprocess.run([sys.executable, str(HERE / script), *sys.argv[1:]])
        if done.returncode != 0:
            raise SystemExit(f"{script} falhou ({done.returncode})")
