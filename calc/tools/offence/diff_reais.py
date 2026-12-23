"""Compara duas rodadas de builds reais (report-reais.json): campos que mudaram de estado.

Uso: python calc/tools/offence/diff_reais.py <antes.json> [depois.json]   (depois = calc/oracle/report-reais.json)
Antes de comparar roda `parity.py --reais --json` se `--rodar` for dado.
"""
import json, subprocess, sys
from pathlib import Path
CALC = Path(__file__).resolve().parents[2]
sys.stdout.reconfigure(encoding="utf-8")
args = [a for a in sys.argv[1:] if not a.startswith("--")]
if "--rodar" in sys.argv:
    subprocess.run([sys.executable, str(CALC / "oracle" / "parity.py"), "--reais", "--json"], capture_output=True)
before = json.loads(Path(args[0]).read_text(encoding="utf-8"))
after = json.loads(Path(args[1] if len(args) > 1 else CALC / "oracle" / "report-reais.json").read_text(encoding="utf-8"))
def table(r): return {(c["caso"], f["campo"]): f for c in r["casos"] for f in c["campos"]}
a, b = table(before), table(after)
count = lambda t: {s: sum(1 for f in t.values() if f["estado"] == s) for s in ("ok", "difere", "falta")}
print("antes ", count(a)); print("depois", count(b))
worse = [(k, a[k], b[k]) for k in a if k in b and a[k]["estado"] == "ok" and b[k]["estado"] != "ok"]
better = [(k, a[k], b[k]) for k in a if k in b and a[k]["estado"] != "ok" and b[k]["estado"] == "ok"]
print(f"pioraram: {len(worse)}")
for k, x, y in worse: print("  PIOROU", k[0], k[1], "pob", y["pob"], "antes", x["motor"], "agora", y["motor"])
print(f"fecharam: {len(better)}")
if "--fecharam" in sys.argv:
    for k, x, y in better: print("  ok", k[0], k[1])
changed = [(k, a[k], b[k]) for k in a if k in b and a[k]["estado"] != "ok" and b[k]["estado"] != "ok" and a[k]["motor"] != b[k]["motor"]]
print(f"mudaram sem fechar: {len(changed)}")
if "--mudaram" in sys.argv:
    for k, x, y in changed: print("  ", k[0], k[1], "pob", y["pob"], "antes", x["motor"], "agora", y["motor"])
