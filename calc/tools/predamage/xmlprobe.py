"""Compara, numa build em XML, TODOS os escalares que o PoB e o motor escrevem (não só os campos do caso).

Uso: python calc/tools/predamage/xmlprobe.py <arquivo.xml> [--all] [--scope calcs|main] [filtro...]
Sem --all mostra só os campos que os dois têm e diferem (0,5% ou 0,06). Serve para achar onde uma diferença nasce:
editar uma cópia do XML (tirar gem, item, nó, config) e medir de novo.
"""
import json, os, subprocess, sys
from pathlib import Path
CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
args = [a for a in sys.argv[1:] if not a.startswith("--")]
show_all = "--all" in sys.argv
scope = "main" if "--scope=main" in sys.argv else "calcs"
path = Path(args[0]).resolve(); filt = [f.lower() for f in args[1:]]
cli = subprocess.run([str(CALC / "target/release/calc-cli.exe"), "--data", str(CALC / "gamedata/1.0"), "--xml", str(path)],
                     capture_output=True, text=True, encoding="utf-8")
eng = json.loads(cli.stdout)
eng = eng[0] if isinstance(eng, list) else eng
eout = eng.get("output") or eng.get("player") or {}
os.chdir(FINDER); sys.path.insert(0, str(FINDER))
from src.lab import Lab
with Lab() as lab:
    lab.load_xml(path.read_text(encoding="utf-8"), "probe")
    pob = lab.req("get_stats", {"scope": scope, "allScalars": True})["stats"]
pob.pop("_meta", None)
if "--dump" in sys.argv:
    print(json.dumps({"keys": list(eng.keys())}, indent=1)[:2000])
for k in sorted(set(pob) | set(eout)):
    p, e = pob.get(k), eout.get(k)
    if filt and not any(f in k.lower() for f in filt): continue
    if isinstance(p, dict) or isinstance(e, dict): continue
    both = isinstance(p, (int, float)) and isinstance(e, (int, float)) and not isinstance(p, bool)
    diff = both and abs(p - e) > max(0.06, 0.005 * abs(p))
    if show_all or filt or diff:
        print(f"{'DIF' if diff else '   '} {k}: pob={p} motor={e}")
