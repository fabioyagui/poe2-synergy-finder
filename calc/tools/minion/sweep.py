"""Varredura de minions: cada skill do jogador que invoca, cada monstro da lista dela e cada skill do monstro, medidos
no PoB e no motor, campo a campo (todos os escalares de `mainOutput.Minion`).

Uso (de qualquer pasta):
  python calc/tools/minion/sweep.py [--so texto] [--sem-comuns] [--espectros N] [--feras N] [--nivel 15] [--campos] [--json arquivo]

- `--so texto`: só as skills (ou monstros) cujo nome contém o texto.
- `--espectros N` / `--feras N`: mede também N espectros / N feras (passo regular pela lista de `minions.json`), pela
  gem "Spectre: {0}" / "Companion: {0}"; 0 = nenhum (padrão), -1 = todos.
- `--sem-comuns`: pula as skills comuns (só espectros e feras).
- `--campos`: no fim, o placar por campo (ok / difere / falta no motor).
- `--json arquivo`: grava as linhas que diferem ou faltam.

Não grava gabarito nem caso: é a ferramenta de procurar o que falta. Casos saem de `make_cases3.py`.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from collections import Counter
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
DATA = CALC / "gamedata" / "1.0"
# `CALC_EXE`: outro executável do motor (cópia própria, quando outra parte está recompilando o `target/` comum).
CLI = Path(os.environ.get("CALC_EXE") or CALC / "target" / "release" / "calc-cli.exe")
SPIRIT = {"stat": "Spirit", "kind": "base", "value": 300, "source": "Custom"}


def engine(builds: list[dict]) -> list[dict]:
    p = subprocess.run([str(CLI), "--data", str(DATA), "--build", "-"], input=json.dumps(builds), capture_output=True, text=True, encoding="utf-8")
    if p.returncode:
        raise SystemExit(p.stderr)
    return json.loads(p.stdout)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--so")
    ap.add_argument("--espectros", type=int, default=0)
    ap.add_argument("--feras", type=int, default=0)
    ap.add_argument("--nivel", type=int, default=15)
    ap.add_argument("--sem-comuns", action="store_true")
    ap.add_argument("--campos", action="store_true")
    ap.add_argument("--json")
    args = ap.parse_args()

    skills = json.loads((DATA / "skills.json").read_text(encoding="utf-8"))
    minions = json.loads((DATA / "minions.json").read_text(encoding="utf-8"))["minions"]
    known = skills["skills"]
    gem_of = {g["granted_effect_id"]: g["name"] for g in skills["gems"].values()}

    def monster_skills(kind: str) -> list[str]:
        return [s for s in minions[kind].get("skill_list", []) if s in known] or ["MeleeAtAnimationSpeed"]

    jobs = []  # (rótulo, build)
    for sid, skill in known.items():
        if args.sem_comuns or skill.get("minion_list") is None or sid not in gem_of:
            continue
        name = gem_of[sid]
        if name.startswith("Spectre") or name.startswith("Companion"):
            continue
        for kind in skill["minion_list"]:
            if kind not in minions:
                continue
            for n, ms in enumerate(monster_skills(kind), 1):
                if args.so and args.so.lower() not in f"{name} {kind} {ms}".lower():
                    continue
                b = {"class": "Witch", "level": 80, "skills": [{"gems": [{"name": name, "level": args.nivel}]}], "mods": [SPIRIT],
                     "config": {"customMods": "+300 to Spirit"}, "minions": [{"group": 1, "gem": 1, "minion": kind, "skill": n}]}
                jobs.append((f"{name} / {kind} / {n} {ms}", b))
    for count, gem, key, flag in ((args.espectros, "Spectre: {0}", "spectres", True), (args.feras, "Companion: {0}", "beasts", False)):
        if not count:
            continue
        pool = [k for k, v in minions.items() if bool(v.get("spectre")) and (flag or v.get("companion_reservation") is not None)]
        if args.so:
            pool = [k for k in pool if args.so.lower() in k.lower() or args.so.lower() in minions[k]["name"].lower()]
        step = 1 if count < 0 else max(1, len(pool) // count)
        for kind in pool[::step]:
            for n, ms in enumerate(monster_skills(kind), 1):
                b = {"class": "Witch", "level": 80, "skills": [{"gems": [{"name": gem, "level": args.nivel}]}], "mods": [SPIRIT],
                     "config": {"customMods": "+300 to Spirit"}, key: [kind], "minions": [{"group": 1, "gem": 1, "minion": kind, "skill": n}]}
                jobs.append((f"{gem} / {minions[kind]['name']} / {n} {ms}", b))
    print(f"{len(jobs)} medições")
    if not jobs:
        return

    out = engine([b for _, b in jobs])
    os.chdir(FINDER)
    sys.path.insert(0, str(FINDER))
    sys.path.insert(0, str(CALC / "oracle"))
    from src.lab import Lab
    import parity

    board: dict[str, Counter] = {}
    rows = []
    with Lab() as lab:
        for (label, b), eng in zip(jobs, out):
            try:
                parity.measure_pob(lab, {"name": "sweep", "build": b, "fields": ["Life"], "minion_fields": ["Life"]})
                pob = lab.req("get_stats", {"scope": "main", "fields": ["Minion"]})["stats"].get("Minion") or {}
            except Exception as err:  # noqa: BLE001
                print(f"ERRO PoB {label}: {err}")
                continue
            got = (eng.get("minions") or [{}])[0].get("output", {})
            bad = []
            for k, p in sorted(pob.items()):
                if isinstance(p, bool) or not isinstance(p, (int, float)):
                    continue
                e = got.get(k)
                state = "falta" if e is None else "ok" if abs(p - e) <= max(0.06, 0.005 * abs(p)) else "difere"
                board.setdefault(k, Counter())[state] += 1
                if state != "ok":
                    bad.append((k, p, e, state))
                    rows.append({"medida": label, "campo": k, "pob": p, "motor": e, "estado": state, "build": b})
            differ = [f"{k} pob {p:g} motor {e:g}" for k, p, e, s in bad if s == "difere"]
            lacking = [k for k, _, _, s in bad if s == "falta"]
            if not pob:
                print(f"-- {label}: o PoB não devolveu minion")
            elif differ:
                print(f"!= {label}: " + "; ".join(differ[:8]) + (f" (+{len(differ) - 8})" if len(differ) > 8 else ""))
            else:
                print(f"ok {label} (faltam {len(lacking)})")
    if args.campos:
        print("\ncampo: ok / difere / falta")
        for k in sorted(board, key=lambda k: (-(board[k]["difere"]), -(board[k]["falta"]), k)):
            c = board[k]
            print(f"  {k}: {c['ok']} / {c['difere']} / {c['falta']}")
    if args.json:
        Path(args.json).write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
