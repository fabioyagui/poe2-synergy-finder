"""Confere o importador contra o PoB: a build que `calc-import` lê de um XML é a mesma que o PoB carrega?

Uso (de qualquer pasta; antes: `cargo build --release` em calc/):
  python calc/tools/import/verify.py                 # todos os XMLs de builds-teste/ e de calc/oracle/builds/
  python calc/tools/import/verify.py --only squire   # só os caminhos que contêm o texto
  python calc/tools/import/verify.py --codes         # também: o código de importação (*.codigo-pob.txt) dá a mesma build do XML?

Para cada XML: o PoB do Finder abre o arquivo (`Lab.load_xml`) e o motor o importa (`calc-cli --xml`). Compara
classe, ascendência, nível, nós alocados, item por slot, grupos de skill (gems, nível, qualidade, ligado), grupo
principal e cada `<Input>` da config. Grava `calc/tools/import/verify-report.json`. Nada é escrito fora de calc/.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parent.parent
FINDER = CALC.parent
CLI = CALC / "target" / "release" / ("calc-cli.exe" if os.name == "nt" else "calc-cli")
DATA = CALC / "gamedata" / "1.0"


def gem_names() -> dict:
    """id do efeito -> nome da gem (o importador troca um nome ambíguo pelo id do efeito)."""
    skills = json.loads((DATA / "skills.json").read_text(encoding="utf-8"))
    out = {s["id"]: s.get("name", k) for k, s in skills["skills"].items()}
    out.update({g["granted_effect_id"]: g["name"] for g in skills["gems"].values()})
    return out


GEM_NAME: dict = {}


def xml_files(only: str | None) -> list[Path]:
    files = sorted((FINDER / "builds-teste").rglob("*.xml")) + sorted((CALC / "oracle" / "builds").rglob("*.xml"))
    return [f for f in files if not only or only.lower() in str(f).lower()]


def engine_import(paths: list[Path]) -> list[dict]:
    out = []
    for i in range(0, len(paths), 40):
        chunk = paths[i:i + 40]
        args = [str(CLI), "--data", str(DATA)]
        for p in chunk:
            args += ["--xml", str(p)]
        proc = subprocess.run(args, capture_output=True, text=True, encoding="utf-8")
        if proc.returncode:
            raise SystemExit(f"calc-cli falhou: {proc.stderr.strip()}")
        res = json.loads(proc.stdout)
        out.extend(res if isinstance(res, list) else [res])
    return out


def same_number(a, b) -> bool:
    try:
        return abs(float(a) - float(b)) < 1e-9
    except (TypeError, ValueError):
        return a == b


def compare(lab, path: Path, eng: dict) -> dict:
    problems: list[str] = []
    row = {"arquivo": str(path.relative_to(FINDER)).replace("\\", "/"), "problemas": problems}
    if "error" in eng:
        problems.append("importador: " + eng["error"])
        return row
    imp = eng["import"]
    b = imp["build"]
    row["avisos"] = imp["warnings"]
    lab.load_xml(path.read_text(encoding="utf-8"), "verify")
    info = lab.req("get_build_info")["info"]
    tree = lab.req("get_tree")["tree"]
    items = lab.req("get_items")["items"]
    skills = lab.req("get_skills")["skills"]
    config = lab.req("get_config")["config"]["input"]
    row["arvore_pob"] = tree.get("treeVersion")

    if info["className"] != b["class"]:
        problems.append(f"classe: PoB {info['className']}, importador {b['class']}")
    asc = info.get("ascendClassName")
    if (asc if asc and asc != "None" else None) != b.get("ascendancy"):
        problems.append(f"ascendência: PoB {asc}, importador {b.get('ascendancy')}")
    if info["level"] != b["level"]:
        problems.append(f"nível: PoB {info['level']}, importador {b['level']}")

    pob_nodes, got_nodes = {int(n) for n in tree["nodes"]}, set(b["passives"])
    row["nos"] = len(pob_nodes)
    # O PoB lista também os nós do conjunto de armas inativo (valem só com a condição WeaponSet<n>).
    inactive = set(imp.get("inactive_weapon_set_nodes", []))
    if inactive:
        row.setdefault("notas", []).append(f"{len(inactive)} nós do conjunto de armas inativo fora da build")
    if pob_nodes != got_nodes | inactive:
        only_pob, only_imp = pob_nodes - got_nodes - inactive, (got_nodes | inactive) - pob_nodes
        problems.append(f"nós: só no PoB {sorted(only_pob)[:12]} ({len(only_pob)}), só no importador {sorted(only_imp)[:12]} ({len(only_imp)})")

    # Com o conjunto de armas 2 ou 3 ativo o importador troca os nomes dos slots de arma: desfaz para comparar.
    ws = imp.get("weapon_set", 1)
    suffix = {2: " Swap", 3: " Set 3"}.get(ws, "")
    def pob_slot(name: str) -> str:
        if not suffix:
            return name
        for hand in ("Weapon 1", "Weapon 2"):
            if name == hand:
                return hand + suffix
            if name == hand + suffix:
                return hand
        return name
    pob_items = {i["slot"]: i for i in items if i.get("id")}
    # Joia em socket não alocado: o PoB mostra o slot mas não conta a joia; o importador a deixa de fora com aviso.
    for slot in [s for s in pob_items if s.startswith("Jewel ") and s[6:].isdigit() and int(s[6:]) not in pob_nodes]:
        row.setdefault("notas", []).append(f"{slot}: joia em socket não alocado, fora da build")
        del pob_items[slot]
    got_items = {pob_slot(i["slot"]): i for i in b["items"]}
    row["itens"] = len(pob_items)
    if set(pob_items) != set(got_items):
        problems.append(f"slots: só no PoB {sorted(set(pob_items) - set(got_items))}, só no importador {sorted(set(got_items) - set(pob_items))}")
    for slot in set(pob_items) & set(got_items):
        head = lambda t: [l.strip() for l in t.splitlines() if l.strip()][:3]
        if head(pob_items[slot].get("raw", "")) != head(got_items[slot]["text"]):
            problems.append(f"item em {slot}: PoB {head(pob_items[slot].get('raw', ''))}, importador {head(got_items[slot]['text'])}")

    pob_groups = skills.get("groups", [])
    row["grupos"] = len(pob_groups)
    granted = set(imp.get("granted_groups", []))
    main = b["main"]["group"]
    row["grupo_principal"] = main
    notes = row.setdefault("notas", [])
    if len(pob_groups) < len(b["skills"]):
        problems.append(f"grupos de skill: PoB {len(pob_groups)}, importador {len(b['skills'])}")
    elif len(pob_groups) > len(b["skills"]):
        extra = [g["gems"][0].get("nameSpec") if g["gems"] else "?" for g in pob_groups[len(b["skills"]):]]
        row["grupos_criados_pelo_pob"] = extra
        notes.append(f"o PoB criou {len(extra)} grupos concedidos que o XML não tem: {', '.join(map(str, extra))}")
    for n, (pg, eg) in enumerate(zip(pob_groups, b["skills"]), 1):
        want = [(g.get("nameSpec") or g.get("name"), g.get("level"), g.get("quality") or 0, bool(g.get("enabled"))) for g in pg["gems"]]
        got = [(GEM_NAME.get(g["name"], g["name"]), g["level"], g.get("quality", 0), g.get("enabled", True)) for g in eg["gems"]]
        if (n - 1) in granted:
            # Grupo concedido: o PoB o refaz da fonte a cada cálculo (nível limitado pelo nível do personagem).
            if want != got:
                row.setdefault("concedidos_diferentes", []).append({"grupo": n, "pob": want, "importador": got})
            continue
        if bool(pg.get("enabled")) != bool(eg.get("enabled", True)):
            problems.append(f"grupo {n}: ligado no PoB {pg.get('enabled')}, importador {eg.get('enabled')}")
        # No grupo principal o importador pode ter posto a gem medida em primeiro (mainActiveSkill > 1).
        if (sorted(want) != sorted(got)) if n == main else (want != got):
            problems.append(f"grupo {n}: PoB {want}, importador {got}")
    if row.get("concedidos_diferentes"):
        notes.append(f"{len(row['concedidos_diferentes'])} grupos concedidos com nível ou skill diferente no PoB depois do cálculo")
    if not notes:
        del row["notas"]

    for key, value in b.get("config", {}).items():
        if key == "customMods":
            continue
        if re.fullmatch(r"active(Flask|Charm)\d+", key):
            continue   # vem do `active` do <Slot> do frasco ou charm, não de um <Input>: o PoB não o tem na config
        if key not in config:
            # O PoB não guarda entrada desligada (false) nem valor igual ao padrão.
            if value not in (False, 0, ""):
                problems.append(f"config {key}: importador {value!r}, o PoB não tem a entrada")
        elif not same_number(config[key], value):
            problems.append(f"config {key}: PoB {config[key]!r}, importador {value!r}")
    row["config_so_no_pob"] = sorted(k for k in config if k not in b.get("config", {}))
    return row


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--codes", action="store_true")
    args = ap.parse_args()
    files = xml_files(args.only)
    GEM_NAME.update(gem_names())
    if not files:
        raise SystemExit("nenhum XML")
    engine = engine_import(files)

    codes = []
    if args.codes:
        pairs = [(f, f.with_name(f.stem + ".codigo-pob.txt")) for f in files]
        pairs = [(x, c) for x, c in pairs if c.exists()]
        by_file = {str(f): e for f, e in zip(files, engine)}
        from_code = engine_import([c for _, c in pairs]) if pairs else []
        for (x, c), e in zip(pairs, from_code):
            a, b_ = by_file[str(x)].get("import", {}).get("build"), e.get("import", {}).get("build")
            codes.append({"arquivo": str(c.relative_to(FINDER)).replace("\\", "/"), "igual_ao_xml": a is not None and a == b_,
                          "erro": e.get("error")})

    os.chdir(FINDER)
    sys.path.insert(0, str(FINDER))
    from src.lab import Lab
    rows = []
    with Lab() as lab:
        for path, eng in zip(files, engine):
            try:
                rows.append(compare(lab, path, eng))
            except Exception as exc:  # o PoB pode recusar um arquivo: registra e segue
                rows.append({"arquivo": str(path.relative_to(FINDER)).replace("\\", "/"), "problemas": [f"PoB: {exc}"]})
                lab.restart_if_dead()
    bad = [r for r in rows if r["problemas"]]
    for r in rows:
        print(("DIFERE " if r["problemas"] else "OK     ") + r["arquivo"])
        for p in r["problemas"]:
            print("         " + p)
    print(f"\n{len(rows)} XMLs | iguais ao PoB: {len(rows) - len(bad)} | com diferença: {len(bad)}"
          f" | com grupos concedidos que o PoB refaz: {sum(bool(r.get('concedidos_diferentes') or r.get('grupos_criados_pelo_pob')) for r in rows)}")
    if codes:
        same = sum(c["igual_ao_xml"] for c in codes)
        print(f"códigos de importação: {len(codes)} | mesma build do XML: {same}")
        for c in codes:
            if not c["igual_ao_xml"]:
                print("         difere: " + c["arquivo"] + (f" ({c['erro']})" if c["erro"] else ""))
    (HERE / "verify-report.json").write_text(json.dumps(
        {"quando": datetime.now().isoformat(timespec="seconds"), "xmls": rows, "codigos": codes}, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
