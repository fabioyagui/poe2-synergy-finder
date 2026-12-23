"""Compara o PoB e o motor numa build de caso (JSON), em TODOS os escalares que os dois escrevem.

Uso: python calc/tools/predamage/compare.py <arquivo de casos.json> [nome do caso ...] [--all] [--campos a,b]
Mede o PoB como o `oracle/parity.py` (mesma função `measure_pob`), mas lê a saída inteira (`allScalars`).
"""
import json, subprocess, sys
from pathlib import Path
CALC = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(CALC / "oracle"))
import parity  # noqa: E402  (muda o diretório para o Finder e importa o laboratório)

args = [a for a in sys.argv[1:] if not a.startswith("--")]
show_all = "--all" in sys.argv
campos = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--campos=")), None)
cases = json.loads(Path(args[0]).resolve().read_text(encoding="utf-8"))
cases = [c for c in cases if len(args) == 1 or any(n in c["name"] for n in args[1:])]
proc = subprocess.run([str(parity.CLI), "--data", str(parity.DATA), "--build", "-"], input=json.dumps([c["build"] for c in cases]),
                      capture_output=True, text=True, encoding="utf-8")
engine = json.loads(proc.stdout)
import os  # noqa: E402
os.chdir(parity.FINDER); sys.path.insert(0, str(parity.FINDER))
from src.lab import Lab  # noqa: E402
with Lab() as lab:
    for case, eng in zip(cases, engine):
        probe = dict(case, fields=["Speed"])
        parity.measure_pob(lab, probe)
        pob = lab.req("get_stats", {"scope": "main", "allScalars": True})["stats"]
        pob.pop("_meta", None)
        out = eng["output"]
        print(f"== {case['name']}")
        for k in sorted(set(pob) | set(out)):
            p, e = pob.get(k), out.get(k)
            if campos and k not in campos:
                continue
            if isinstance(p, (dict, list, str)) or isinstance(p, bool):
                continue
            both = isinstance(p, (int, float)) and isinstance(e, (int, float))
            diff = both and abs(p - e) > max(0.06, 0.005 * abs(p))
            if diff or show_all or campos:
                print(f"  {'DIF' if diff else '   '} {k}: pob={p} motor={e}")
        for u in eng["unmodelled"]:
            if u["source"] == "Skill" or "PoB" in u["what"]:
                print("  aviso:", u["source"], u["what"])
