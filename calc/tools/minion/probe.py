"""Sonda de minion: a mesma build no PoB e no motor, campos do minion (e do jogador) lado a lado.

Uso (de qualquer pasta):
  python calc/tools/minion/probe.py <nome do xml em oracle/builds/reais, sem .xml | caminho de xml> [filtro...]
  python calc/tools/minion/probe.py --caso <nome de um caso de oracle/cases> [filtro...]
  python calc/tools/minion/probe.py --build '<build.json do motor>' [filtro...]
Opções: --todos (mostra também os iguais), --faltam (também os campos que só o PoB tem), --sem (lista o `unmodelled` do motor), --jogador (campos do jogador
também), --main (escopo `main` do PoB, o do parity.py; o padrão é `calcs`, que traz todos os campos).
"""
import json, os, subprocess, sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
os.chdir(FINDER)
sys.path.insert(0, str(FINDER))
sys.path.insert(0, str(CALC / "oracle"))
sys.stdout.reconfigure(encoding="utf-8")

argv = sys.argv[1:]
flags = {a for a in argv if a in ("--todos", "--sem", "--jogador", "--main", "--faltam")}
argv = [a for a in argv if a not in flags]
cli = CALC / "target" / "release" / "calc-cli.exe"
data = str(CALC / "gamedata" / "1.0")


def engine_build(build):
    p = subprocess.run([str(cli), "--data", data, "--build", "-"], input=json.dumps([build]), capture_output=True, text=True, encoding="utf-8")
    if p.returncode:
        raise SystemExit(p.stderr)
    return json.loads(p.stdout)[0]


from src.lab import Lab
import parity

if argv[0] in ("--caso", "--build"):
    if argv[0] == "--caso":
        case = next(c for c in parity.load_cases(None) if c["name"] == argv[1])
    else:
        case = {"name": "sonda", "build": json.loads(argv[1]), "fields": ["Life"], "minion_fields": ["Life"]}
    filt = [f.lower() for f in argv[2:]]
    eng = engine_build(case["build"])
    with Lab() as lab:
        parity.measure_pob(lab, case)
        pob = lab.req("get_stats", {"scope": "main" if "--main" in flags else "calcs", "allScalars": True})["stats"]
        # `allScalars` não traz a tabela do minion: pedida à parte.
        MINION = lab.req("get_stats", {"scope": "main" if "--main" in flags else "calcs", "fields": ["Minion"]})["stats"].get("Minion")
else:
    name, filt = argv[0], [f.lower() for f in argv[1:]]
    xml = Path(name) if Path(name).exists() else CALC / "oracle" / "builds" / "reais" / (name + ".xml")
    p = subprocess.run([str(cli), "--data", data, "--xml", str(xml)], capture_output=True, text=True, encoding="utf-8")
    eng = json.loads(p.stdout)
    eng = eng[0] if isinstance(eng, list) else eng
    with Lab() as lab:
        lab.load_xml(xml.read_text(encoding="utf-8"), name)
        pob = lab.req("get_stats", {"scope": "main" if "--main" in flags else "calcs", "allScalars": True})["stats"]
        # `allScalars` não traz a tabela do minion: pedida à parte.
        MINION = lab.req("get_stats", {"scope": "main" if "--main" in flags else "calcs", "fields": ["Minion"]})["stats"].get("Minion")
pob.pop("_meta", None)
minion = MINION or {}
minions = eng.get("minions") or []
out = minions[0]["output"] if minions else {}
print(f"minions do motor: {[(m.get('name'), m.get('count')) for m in minions]}")


def table(pob_side, eng_side, pre):
    for k in sorted(set(pob_side) | set(eng_side)):
        if filt and not any(f in k.lower() for f in filt):
            continue
        p, e = pob_side.get(k), eng_side.get(k)
        if isinstance(p, dict):
            continue
        if isinstance(p, bool):
            p = 1.0 if p else 0.0
        if p is None and not filt:
            continue
        same = isinstance(p, (int, float)) and isinstance(e, (int, float)) and abs(p - e) <= max(0.06, 0.005 * abs(p))
        if same and "--todos" not in flags:
            continue
        if e is None and "--faltam" not in flags and not filt:
            continue
        print(f"{'ok ' if same else '!= ' if e is not None else '-- '}{pre}{k}: pob {p} | motor {e}")


table(minion, out, "minion.")
if "--jogador" in flags:
    table({k: v for k, v in pob.items()}, eng.get("output", {}), "")
if "--sem" in flags:
    for u in eng.get("unmodelled", []):
        print("sem modelo:", u["source"], "|", u["what"])
