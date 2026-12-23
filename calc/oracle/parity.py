"""Teste de gabarito: a mesma build no PoB do Finder e no motor novo, comparada campo a campo.

Uso (de qualquer pasta):
  python calc/oracle/parity.py                 # todos os casos; usa o gabarito guardado, mede no PoB o que faltar
  python calc/oracle/parity.py --only monk     # casos cujo nome contém o texto
  python calc/oracle/parity.py --refresh       # mede tudo de novo no PoB (depois de trocar a versão do PoB)
  python calc/oracle/parity.py --strict        # campo que o motor ainda não calcula também reprova
  python calc/oracle/parity.py --reais         # só os casos de build real (com "xml"); ficam fora da rodada padrão

Caso (calc/oracle/cases/*.json, um objeto ou uma lista):
  {"name": "...", "build": {<build.json do motor>}, "fields": ["Life", ...], "minion_fields": [...],
   "tol": 0.005, "abs": 0.06, "nota": "condições da medida"}

Caso de build real (acréscimo da parte Importador; arquivos `60-real-*.json`):
  {"name": "...", "xml": "<XML do PoB, caminho relativo a calc/ ou ao Finder>", "fields": [...], "minion_fields": [...]}
  No PoB o XML é aberto direto (`Lab.load_xml`); no motor ele é importado por `calc-import` (`calc-cli --xml`).
  Estes casos medem o que falta ao motor em builds inteiras e diferem por desenho: só rodam com `--reais`, nunca
  na rodada padrão, e não reprovam (saída 0, a não ser com `--strict`). `--reais --json` grava
  calc/oracle/report-reais.json (com os avisos do importador em cada caso). Relatório: calc/docs/builds-reais.md.

Estados por campo: ok | difere | falta (o motor não escreveu o campo) | sem gabarito (o PoB não devolveu o campo).
O PoB é o gabarito do que ele modela. Onde ele erra ou não modela (ex.: Summon Squire), o caso leva
"esperado": {campo: valor} com a fonte em "nota", e esse valor vence o do PoB.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

ORACLE = Path(__file__).resolve().parent
CALC = ORACLE.parent
FINDER = CALC.parent
GOLDEN = ORACLE / "golden"
CLI = CALC / "target" / "release" / ("calc-cli.exe" if os.name == "nt" else "calc-cli")
DATA = CALC / "gamedata" / "1.0"


def xml_path(case: dict) -> Path:
    """XML de um caso de build real: caminho relativo a calc/ ou ao Finder."""
    for root in (CALC, FINDER):
        if (root / case["xml"]).exists():
            return root / case["xml"]
    raise SystemExit(f"{case['name']}: não achei o XML {case['xml']}")


def case_key(case: dict):
    """O que identifica a build do caso no gabarito guardado: a build, ou o XML e o conteúdo dele."""
    if "xml" in case:
        import hashlib
        return {"xml": case["xml"], "sha1": hashlib.sha1(xml_path(case).read_bytes()).hexdigest()}
    return case["build"]


def load_cases(only: str | None, reais: bool = False) -> list[dict]:
    cases = []
    for path in sorted((ORACLE / "cases").glob("*.json")):
        loaded = json.loads(path.read_text(encoding="utf-8"))
        cases.extend(loaded if isinstance(loaded, list) else [loaded])
    names = [c["name"] for c in cases]
    if len(set(names)) != len(names):
        raise SystemExit("nomes de caso repetidos: " + ", ".join(sorted({n for n in names if names.count(n) > 1})))
    # Casos com "xml" (builds reais) só entram com --reais, e sozinhos: não fazem a rodada padrão falhar.
    cases = [c for c in cases if ("xml" in c) == reais]
    return [c for c in cases if not only or only.lower() in c["name"].lower()]


def pob_version() -> str:
    cfg = json.loads((FINDER / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    return Path(cfg["pob_src_path"]).parent.name


def golden_path(case: dict) -> Path:
    return GOLDEN / (case["name"].replace("/", "_").replace(" ", "_") + ".json")


def measure_pob(lab, case: dict) -> dict:
    """Monta a build do caso no PoB pelo laboratório do Finder e lê os campos pedidos."""
    if "xml" in case:
        # Build real: o PoB abre o arquivo como ele é (Spec, ItemSet, SkillSet, ConfigSet e skill principal do XML).
        lab.load_xml(xml_path(case).read_text(encoding="utf-8"), case["name"])
        minion_fields = case.get("minion_fields", [])
        stats = lab.stats(case["fields"], minion=bool(minion_fields))
        minion = stats.pop("minion", None) or {}
        return {"pob": pob_version(), "fields": stats, "minion": {k: minion.get(k) for k in minion_fields}}
    b = case["build"]
    lab.new_build(b["class"], b["level"], b.get("ascendancy"), nodes=b.get("passives", []))
    choices = b.get("attribute_choices") or {}
    if choices:
        # Sem a escolha gravada no XML o PoB não dá atributo nenhum pelos nós "+5 to any Attribute".
        lab.attribute_override(*([int(n) for n, a in choices.items() if a == attr] for attr in ("Str", "Dex", "Int")))
    for item in b.get("items", []):
        lab.equip(item["slot"], item["text"])
    groups = []
    for g in b.get("skills", []):
        groups.append(lab.group([(gem["name"], gem.get("level", 1), gem.get("quality", 0)) for gem in g["gems"]]))
    config = b.get("config") or {}
    if config:
        # Acréscimo da parte Itens 2: conjunto de armas e frascos/charms ligados não são config do PoB; vão pelo XML.
        sys.path.insert(0, str(CALC / "tools" / "items"))
        import pob_extras
        config, extras = pob_extras.split(config)
        if config:
            lab.config(config)
        pob_extras.apply(lab, extras)
    if groups:
        main = b.get("main", {})
        group = groups[main.get("group", 1) - 1]
        if main.get("part", 1) > 1:
            # O bridge ignora `skillPart`: a parte só vale gravada no XML (Lab.select_part).
            lab.select_part(group, main["part"])
        else:
            lab.select(group, 1)
    # Acréscimo da parte Minions 2: escolha de minion, skill do minion, contagem da gem e biblioteca de espectros e
    # feras não são ação do laboratório; vão pelo XML.
    sys.path.insert(0, str(CALC / "tools" / "minion"))
    import pob_minion
    pob_minion.apply(lab, b, groups)
    minion_fields = case.get("minion_fields", [])
    stats = lab.stats(case["fields"], minion=bool(minion_fields))
    minion = stats.pop("minion", None) or {}
    return {"pob": pob_version(), "fields": stats, "minion": {k: minion.get(k) for k in minion_fields}}


def goldens(cases: list[dict], refresh: bool) -> dict[str, dict]:
    version = pob_version()
    out, todo = {}, []
    for case in cases:
        path = golden_path(case)
        saved = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        wanted = set(case["fields"]) | set(case.get("minion_fields", []))
        have = set((saved or {}).get("fields", {})) | set((saved or {}).get("minion", {}))
        same_build = saved is not None and saved.get("build") == case_key(case)
        if refresh or not same_build or saved.get("pob") != version or not wanted <= have:
            todo.append(case)
        else:
            out[case["name"]] = saved
    if todo:
        os.chdir(FINDER)
        sys.path.insert(0, str(FINDER))
        from src.lab import Lab
        with Lab() as lab:
            for case in todo:
                result = measure_pob(lab, case)
                result["build"] = case_key(case)
                GOLDEN.mkdir(exist_ok=True)
                golden_path(case).write_text(json.dumps(result, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
                out[case["name"]] = result
        print(f"gabarito medido no PoB ({version}): {len(todo)} caso(s)")
    return out


def run_engine(cases: list[dict]) -> list[dict]:
    if not CLI.exists():
        raise SystemExit(f"falta {CLI}: rode `cargo build --release` em calc/")
    if cases and "xml" in cases[0]:
        # Builds reais: o motor importa cada XML (`import` no resultado traz a build lida e os avisos).
        args = [str(CLI), "--data", str(DATA)]
        for c in cases:
            args += ["--xml", str(xml_path(c))]
        proc = subprocess.run(args, capture_output=True, text=True, encoding="utf-8")
        if proc.returncode:
            raise SystemExit(f"calc-cli falhou: {proc.stderr.strip()}")
        out = json.loads(proc.stdout)
        out = out if isinstance(out, list) else [out]
        for c, r in zip(cases, out):
            if "error" in r:   # não importou ou não calculou: todos os campos ficam como falta
                r.update({"output": {}, "minions": [], "unmodelled": [{"source": "Erro", "what": r["error"]}], "micros": 0.0})
        return out
    proc = subprocess.run([str(CLI), "--data", str(DATA), "--build", "-"], input=json.dumps([c["build"] for c in cases]),
                          capture_output=True, text=True, encoding="utf-8")
    if proc.returncode:
        raise SystemExit(f"calc-cli falhou: {proc.stderr.strip()}")
    return json.loads(proc.stdout)


def compare(case: dict, golden: dict, engine: dict) -> list[dict]:
    rel, absolute = case.get("tol", 0.005), case.get("abs", 0.06)
    expected_override = case.get("esperado", {})
    minion_out = engine["minions"][0]["output"] if engine.get("minions") else {}
    rows = []
    for scope, fields, want_all, got_all in (("", case["fields"], golden["fields"], engine["output"]),
                                             ("minion.", case.get("minion_fields", []), golden["minion"], minion_out)):
        for f in fields:
            want = expected_override.get(scope + f, want_all.get(f))
            got = got_all.get(f)
            if not isinstance(want, (int, float)) or isinstance(want, bool):
                state = "sem gabarito"
            elif got is None:
                state = "falta"
            elif abs(got - want) <= max(absolute, rel * abs(want)):
                state = "ok"
            else:
                state = "difere"
            rows.append({"campo": scope + f, "pob": want, "motor": got, "estado": state,
                         "fonte": "esperado" if scope + f in expected_override else "pob"})
    return rows


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("--json", action="store_true", help="grava calc/oracle/report.json (com --reais: report-reais.json)")
    ap.add_argument("--reais", action="store_true", help="só os casos de build real (XML do PoB); fora da rodada padrão")
    args = ap.parse_args()

    cases = load_cases(args.only, args.reais)
    if not cases:
        raise SystemExit("nenhum caso")
    gold = goldens(cases, args.refresh)
    results = run_engine(cases)

    totals = {"ok": 0, "difere": 0, "falta": 0, "sem gabarito": 0}
    report = []
    for case, engine in zip(cases, results):
        rows = compare(case, gold[case["name"]], engine)
        count = {s: sum(r["estado"] == s for r in rows) for s in totals}
        for s in totals:
            totals[s] += count[s]
        bad = [r for r in rows if r["estado"] != "ok"]
        mark = "OK    " if not bad else "DIFERE" if count["difere"] else "FALTA "
        print(f"{mark} {case['name']}: {count['ok']}/{len(rows)} campos, {engine['micros']:.1f} µs"
              + (f", {len(engine['unmodelled'])} sem modelo" if engine["unmodelled"] else ""))
        for r in bad:
            print(f"         {r['campo']}: {r['estado']} (gabarito {r['pob']}, motor {r['motor']})")
        report.append({"caso": case["name"], "nota": case.get("nota", ""), "campos": rows,
                       "sem_modelo": engine["unmodelled"], "micros": engine["micros"]})
        if "xml" in case:
            imp = engine.get("import", {})
            report[-1].update({"xml": case["xml"], "avisos": imp.get("warnings", []), "erro": engine.get("error"),
                               "build": imp.get("build")})

    print(f"\n{len(cases)} casos | " + " | ".join(f"{k}: {v}" for k, v in totals.items()))
    if args.json:
        from datetime import datetime
        name = "report-reais.json" if args.reais else "report.json"
        (ORACLE / name).write_text(json.dumps({"pob": pob_version(), "quando": datetime.now().isoformat(timespec="seconds"),
                                               "totais": totals, "casos": report},
                                                       ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if args.reais and not args.strict:
        return 0   # builds reais diferem por desenho: medem o que falta, não reprovam
    failed = totals["difere"] or (args.strict and totals["falta"])
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
