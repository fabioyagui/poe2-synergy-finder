"""Sonda de build real para a parte Ataque: o mesmo XML no PoB e no motor, campo a campo.

Uso: python calc/tools/offence/realprobe.py <nome[,nome...] do xml em oracle/builds/reais, sem .xml> [filtro de campo...]
Imprime os campos escalares do PoB (escopo calcs) ao lado do que o motor escreveu; `--todos` mostra também os iguais;
`--sem` lista o `unmodelled` do motor.
"""
import json, os, subprocess, sys
from pathlib import Path
CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
os.chdir(FINDER); sys.path.insert(0, str(FINDER))
from src.lab import Lab

sys.stdout.reconfigure(encoding="utf-8")
args = [a for a in sys.argv[1:] if not a.startswith("--")]
flags = {a for a in sys.argv[1:] if a.startswith("--")}
names, filt = args[0].split(","), [f.lower() for f in args[1:]]
cli = CALC / "target" / "release" / "calc-cli.exe"
lab = Lab()
for name in names:
  xml = Path(name) if Path(name).exists() else CALC / "oracle" / "builds" / "reais" / (name + ".xml")
  eng = json.loads(subprocess.run([str(cli), "--data", str(CALC / "gamedata" / "1.0"), "--xml", str(xml)],
                                capture_output=True, text=True, encoding="utf-8").stdout)
  eng = eng[0] if isinstance(eng, list) else eng
  out = eng.get("output", {})
  lab.load_xml(xml.read_text(encoding="utf-8"), name)
  pob = lab.req("get_stats", {"scope": "calcs", "allScalars": True})["stats"]
  pob.pop("_meta", None)
  flat = {}
  def walk(d, pre=""):
    for k, v in d.items():
        if isinstance(v, dict): walk(v, pre + k + ".")
        else: flat[pre + k] = v
  walk(pob)
  print("##", name)
  for k in sorted(set(flat) | set(out)):
      if filt and not any(f in k.lower() for f in filt): continue
      p, e = flat.get(k), out.get(k)
      if isinstance(p, bool): p = 1.0 if p else 0.0
      if p is None and (e is None or not filt): continue
      same = isinstance(p, (int, float)) and isinstance(e, (int, float)) and abs(p - e) <= max(0.06, 0.005 * abs(p))
      if same and "--todos" not in flags: continue
      if e is None and not filt and p in (0, None): continue
      print(f"{'=' if same else ('!' if e is not None else ' ')} {k}: pob {p} | motor {e}")
  if "--sem" in flags:
      for u in eng.get("unmodelled", []): print("  sem modelo:", u.get("source"), "|", u.get("what"))

lab.close()
