"""Acha os nós da árvore que fazem um campo diferir numa build real (parte Núcleo).

Uso: python calc/tools/statmap/bisect_tree.py [--only texto] [--campos Life,Armour]

Como mede: o PoB poda os nós desligados do início ao abrir um XML. Por isso (1) cada nó é retirado sozinho para saber
o que cai junto com ele (quanto mais cai, mais perto do início ele está); (2) os nós são postos nessa ordem, um por
vez, e a cada passo o PoB e o motor medem **o conjunto que o PoB manteve**. O nó culpado é aquele em que a diferença
motor − PoB de um campo muda (em valor absoluto e em razão; só uma das duas = suspeito: pode ser um nó certo
multiplicando um erro que já existia). Grava calc/tools/statmap/bisect-tree.json.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
CLI = CALC / "target" / "release" / "calc-cli.exe"
DATA = CALC / "gamedata" / "1.0"
SPEC = re.compile(r'(<Spec [^>]*?\bnodes=")([^"]*)(")')


def with_nodes(xml: str, nodes) -> str:
    m = SPEC.search(xml)
    return xml[:m.start(2)] + ",".join(str(n) for n in nodes) + xml[m.end(2):]


def engine(paths):
    out = []
    for i in range(0, len(paths), 40):
        args = [str(CLI), "--data", str(DATA)]
        for p in paths[i:i + 40]:
            args += ["--xml", str(p)]
        res = json.loads(subprocess.run(args, capture_output=True, text=True, encoding="utf-8").stdout)
        out.extend(res if isinstance(res, list) else [res])
    return out


def differs(want, got, rel=0.005, absolute=0.06):
    if not isinstance(want, (int, float)) or got is None:
        return False
    return abs(got - want) > max(absolute, rel * abs(want))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--campos")
    args = ap.parse_args()
    cases = json.loads((CALC / "oracle" / "cases" / "60-real-builds.json").read_text(encoding="utf-8"))
    cases = [c for c in cases if not args.only or args.only in c["name"]]
    passives = {n["id"]: n for n in json.loads((DATA / "passives.json").read_text(encoding="utf-8"))}
    os.chdir(FINDER)
    sys.path.insert(0, str(FINDER))
    from src.lab import Lab
    report = {}
    with tempfile.TemporaryDirectory(prefix="calc-bisect-") as tmp, Lab() as lab:
        for case in cases:
            xml = next(r / case["xml"] for r in (CALC, FINDER) if (r / case["xml"]).exists()).read_text(encoding="utf-8")
            fields = args.campos.split(",") if args.campos else [f for f in case["fields"]]
            lab.load_xml(xml, "b")
            full = set(lab.allocated())
            nodes = [int(n) for n in SPEC.search(xml).group(2).split(",") if n and int(n) in full]
            dropped = {}
            for n in nodes:
                lab.load_xml(with_nodes(xml, [x for x in nodes if x != n]), "b")
                dropped[n] = len(full - set(lab.allocated()))
            order = sorted(nodes, key=lambda n: (-dropped[n], n))
            steps, paths = [], []
            for k in range(len(order) + 1):
                lab.load_xml(with_nodes(xml, order[:k]), "b")
                kept = sorted(set(lab.allocated()) & set(order[:k]))
                pob = lab.stats(fields)
                pob.pop("minion", None)
                path = Path(tmp) / f"{case['name']}-{k}.xml"
                path.write_text(with_nodes(xml, kept), encoding="utf-8")
                paths.append(path)
                steps.append({"k": k, "node": order[k - 1] if k else None, "kept": kept, "pob": pob})
            for s, e in zip(steps, engine(paths)):
                s["eng"] = {f: e.get("output", {}).get(f) for f in fields}
            culprits = []
            for prev, cur in zip(steps, steps[1:]):
                hit = {}
                for f in fields:
                    p0, e0, p1, e1 = prev["pob"].get(f), prev["eng"].get(f), cur["pob"].get(f), cur["eng"].get(f)
                    if not all(isinstance(v, (int, float)) for v in (p0, e0, p1, e1)):
                        if isinstance(p1, (int, float)) and isinstance(p0, (int, float)) and (e0 is None) != (e1 is None):
                            hit[f] = {"pob": [p0, p1], "motor": [e0, e1], "tipo": "campo some/aparece"}
                        continue
                    d0, d1 = e0 - p0, e1 - p1
                    r0 = e0 / p0 if p0 else 1.0
                    r1 = e1 / p1 if p1 else 1.0
                    tol = max(0.06, 0.005 * abs(p1))
                    da, dr = abs(d1 - d0) > tol, abs(r1 - r0) > 0.005
                    if differs(p1, e1) and (da or dr):
                        hit[f] = {"pob": [p0, p1], "motor": [e0, e1], "tipo": "culpado" if da and dr else "suspeito"}
                # Um nó que religa outros entra junto com eles: todos os que o PoB passou a manter neste passo.
                for nid in sorted(set(cur["kept"]) - set(prev["kept"])) if hit else []:
                    node = passives.get(nid, {})
                    lines = [(s.get("text") or s.get("id")) for s in node.get("stats", [])]
                    opts = {k: [(s.get("text") or s.get("id")) for s in v] for k, v in (node.get("options") or {}).items()}
                    culprits.append({"node": nid, "name": node.get("name"), "linhas": lines, "opcoes": opts, "campos": hit,
                                     "junto_com": len(set(cur["kept"]) - set(prev["kept"])) - 1})
            last = steps[-1]
            bad = [f for f in fields if differs(last["pob"].get(f), last["eng"].get(f))]
            report[case["name"]] = {"nos": len(order), "difere_no_fim": bad, "culpados": culprits}
            print(f"{case['name']}: {len(order)} nós, difere no fim: {bad}")
            for c in culprits:
                if not any(h["tipo"] != "suspeito" for h in c["campos"].values()):
                    continue
                print(f"  {c['node']} {c['name']}: " + "; ".join(f"{f} [{h['tipo']}] pob {h['pob'][0]}->{h['pob'][1]} motor {h['motor'][0]}->{h['motor'][1]}" for f, h in c["campos"].items() if h["tipo"] != "suspeito"))
                for l in c["linhas"]:
                    print(f"      {l}")
            sys.stdout.flush()
    (CALC / "tools" / "statmap" / "bisect-tree.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
