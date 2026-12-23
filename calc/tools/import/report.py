"""Mede o motor nas builds reais e escreve `calc/docs/builds-reais.md`.

Uso (de qualquer pasta; antes: `cargo build --release` em calc/):
  python calc/tools/import/report.py             # roda tudo e reescreve o relatório
  python calc/tools/import/report.py --no-verify # não repete a conferência do importador (usa a última)

Passos:
 1. `oracle/parity.py --reais --json`: placar por build e por campo (`oracle/report-reais.json`).
 2. Retirada de partes: cada build é medida de novo, no PoB e no motor, sem uma parte de cada vez (outros grupos de
    skill, supports do grupo principal, árvore, itens que não são arma) e só com arma + skill principal. A parte cuja
    retirada fecha a diferença de um campo é onde está a causa (`tools/import/bisect-report.json`).
 3. `tools/import/verify.py`: a build importada é a que o PoB carregou (`verify-report.json`).
 4. O relatório, com a data e a hora da rodada; cada rodada fica em `tools/import/rodadas.json`.
Os XMLs das variantes ficam numa pasta temporária; nada é escrito fora de calc/.
"""
from __future__ import annotations

import argparse
import collections
import json
import os
import re
import statistics
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parent.parent
FINDER = CALC.parent
ORACLE = CALC / "oracle"
CLI = CALC / "target" / "release" / ("calc-cli.exe" if os.name == "nt" else "calc-cli")
DATA = CALC / "gamedata" / "1.0"
DOC = CALC / "docs" / "builds-reais.md"

OFFENCE = ["Speed", "HitChance", "CritChance", "CritMultiplier", "AverageDamage", "TotalDPS", "TotalDotDPS", "CombinedDPS"]
VARIANTS = [
    ("outros", "outros grupos de skill (auras, heralds, curses, warcries, skills concedidas)"),
    ("supports", "supports do grupo principal"),
    ("arvore", "árvore de passivas (e joias)"),
    ("itens", "itens que não são arma (armadura, joalheria, frascos, charms)"),
]


# ---------- variantes do XML ----------
def attr(text: str, name: str) -> str:
    m = re.search(r"\b" + name + r'="([^"]*)"', text)
    return m.group(1) if m else ""


def set_attr(tag: str, name: str, value: str) -> str:
    if re.search(r"\b" + name + r'="', tag):
        return re.sub(r"(\b" + name + r'=")[^"]*(")', r"\g<1>" + value + r"\g<2>", tag, count=1)
    return re.sub(r"(/?>)$", f' {name}="{value}"\\1', tag, count=1)


def variant(xml: str, kinds: set[str]) -> str:
    main = int(attr(re.search(r"<Build [^>]*>", xml).group(0), "mainSocketGroup") or 1)
    if "outros" in kinds or "supports" in kinds:
        index = 0

        def group(m):
            nonlocal index
            index += 1
            head, body, tail = m.group(1), m.group(2), m.group(3)
            if index != main and "outros" in kinds:
                head = set_attr(head, "enabled", "false")
            if index == main and "supports" in kinds:
                body = re.sub(r"<Gem [^>]*?/?>", lambda g: set_attr(g.group(0), "enabled", "false")
                              if (attr(g.group(0), "skillId").startswith("Support") or "/SupportGem" in attr(g.group(0), "gemId"))
                              else g.group(0), body)
            return head + body + tail
        xml = re.sub(r"(<Skill\b[^>]*>)(.*?)(</Skill>)", group, xml, flags=re.S)
    if "arvore" in kinds:
        xml = re.sub(r"(<Spec [^>]*?\bnodes=\")[^\"]*(\")", r"\1\2", xml)
        xml = re.sub(r"<WeaponSet\d[^>]*/>", "", xml)
        xml = re.sub(r"<Socket [^>]*/>", "", xml)
    if "itens" in kinds:
        xml = re.sub(r"<Slot [^>]*/>", lambda m: m.group(0) if attr(m.group(0), "name").startswith("Weapon")
                     else set_attr(m.group(0), "itemId", "0"), xml)
    return xml


# ---------- medidas ----------
def engine(paths: list[Path]) -> list[dict]:
    out = []
    for i in range(0, len(paths), 30):
        args = [str(CLI), "--data", str(DATA)]
        for p in paths[i:i + 30]:
            args += ["--xml", str(p)]
        proc = subprocess.run(args, capture_output=True, text=True, encoding="utf-8")
        if proc.returncode:
            raise SystemExit(f"calc-cli falhou: {proc.stderr.strip()}")
        res = json.loads(proc.stdout)
        out.extend(res if isinstance(res, list) else [res])
    return out


def state(want, got, rel=0.005, absolute=0.06) -> str:
    if not isinstance(want, (int, float)) or isinstance(want, bool):
        return "sem gabarito"
    if got is None:
        return "falta"
    return "ok" if abs(got - want) <= max(absolute, rel * abs(want)) else "difere"


def bisect(cases: list[dict]) -> dict:
    """Por caso: {variante: {campo: estado}} para os campos que não fecham na build inteira."""
    os.chdir(FINDER)
    sys.path.insert(0, str(FINDER))
    from src.lab import Lab
    combos = [(k, {k}) for k, _ in VARIANTS] + [("minimo", {k for k, _ in VARIANTS})]
    out = {}
    with tempfile.TemporaryDirectory(prefix="calc-reais-") as tmp, Lab() as lab:
        jobs = []
        for case in cases:
            bad = [r["campo"] for r in case["campos"] if r["estado"] in ("difere", "falta")]
            if not bad or not case.get("xml"):
                continue
            src = next(root / case["xml"] for root in (CALC, FINDER) if (root / case["xml"]).exists())
            xml = src.read_text(encoding="utf-8")
            for key, kinds in combos:
                path = Path(tmp) / f"{case['caso']}--{key}.xml"
                path.write_text(variant(xml, kinds), encoding="utf-8")
                jobs.append((case["caso"], key, path, bad))
        results = engine([j[2] for j in jobs])
        for (name, key, path, bad), eng in zip(jobs, results):
            fields = [f for f in bad if not f.startswith("minion.")]
            minion_fields = [f[7:] for f in bad if f.startswith("minion.")]
            try:
                lab.load_xml(path.read_text(encoding="utf-8"), "bisect")
                stats = lab.stats(fields or ["Life"], minion=bool(minion_fields))
            except Exception as exc:
                out.setdefault(name, {})[key] = {"erro": str(exc)}
                lab.restart_if_dead()
                continue
            minion = stats.pop("minion", None) or {}
            got = eng.get("output", {})
            got_minion = eng["minions"][0]["output"] if eng.get("minions") else {}
            row = {f: {"estado": state(stats.get(f), got.get(f)), "pob": stats.get(f), "motor": got.get(f)} for f in fields}
            row.update({"minion." + f: {"estado": state(minion.get(f), got_minion.get(f)), "pob": minion.get(f), "motor": got_minion.get(f)}
                        for f in minion_fields})
            out.setdefault(name, {})[key] = row
    return out


# ---------- causas ----------
def has(case: dict, text: str) -> bool:
    return any(text in u["what"] for u in case["sem_modelo"])


def cause_of(case: dict, row: dict, parts: dict) -> str:
    """Uma causa por (build, campo) que não fecha. Ordem: o que o motor declara, depois a retirada de partes."""
    field = row["campo"]
    if row["estado"] == "falta":
        if field == "EffectiveMovementSpeedMod":
            return "campo que nenhum módulo escreve: EffectiveMovementSpeedMod"
        if field in OFFENCE:
            if has(case, "skill de totem, trap, mine ou hit simulado"):
                return "skill principal de totem, trap, mine, minion ou hit simulado: dano do jogador não calculado"
            if has(case, "skill de gatilho, canalizada ou warcry"):
                return "skill principal de gatilho, canalizada ou warcry: velocidade e dano não calculados"
            if has(case, "weapon is not usable"):
                return "skill principal sem arma utilizável: o PoB devolve 0, o motor não escreve o campo"
            return "skill principal sem cálculo no motor (sem aviso em unmodelled)"
        if field == "ManaCost":
            return "custo da skill não escrito (Mana paga com Life/Energy Shield, ou recurso que não é Mana nem Life)"
    closes = []
    for key, label in VARIANTS:
        cell = parts.get(key, {}).get(field)
        if cell and cell["estado"] in ("ok", "sem gabarito"):
            closes.append(label)
    if len(closes) == 1:
        return closes[0]
    if len(closes) > 1:
        return ("interação " + " × ".join(c.split(" (")[0] for c in closes)
                + " (retirar qualquer uma fecha: uma parte modifica o que a outra dá)")
    minimal = parts.get("minimo", {}).get(field)
    if minimal and minimal["estado"] in ("ok", "sem gabarito"):
        return "só fecha com tudo retirado (causas em mais de uma parte ao mesmo tempo)"
    if minimal:
        return "persiste só com arma + skill principal (cálculo de base da skill, da arma ou do personagem)"
    return "sem medida de retirada de partes"


def rel_error(row: dict):
    if row["estado"] != "difere" or not row["pob"]:
        return None
    return abs(row["motor"] - row["pob"]) / abs(row["pob"])


def classify_unmodelled(u: dict) -> str:
    src, what = u["source"], u["what"]
    if src == "Defence":
        return "defesa: regras por slot (DoubleBodyArmourDefence, Unbreakable, SlotName)"
    if "+5 to any Attribute sem escolha" in what:
        return "nó \"+5 to any Attribute\" sem escolha no XML (no PoB também não dá nada: não é diferença)"
    if src.startswith("Tree:"):
        return "linha de nó da árvore sem tradução"
    if src.startswith("Item:"):
        return "linha de item sem tradução"
    if src.startswith("Minion") or src.startswith("Squire"):
        return "minion: limite declarado"
    if src == "Skill" or src == "Erro":
        return "skill: " + what.split(":")[0]
    if "efeito global" in what or "Warcry" in what:
        return "efeito global de skill (buff, debuff, warcry) não aplicado"
    if "(LIST)" in what or "tag Multiplier" in what:
        return "stat de skill com mod LIST ou Multiplier composto"
    if src.startswith("Skill:Support"):
        return "stat de support sem tradução"
    return "stat da skill sem tradução (a maioria é visual ou de alvo, sem efeito no número)"


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-verify", action="store_true")
    ap.add_argument("--nota", default="", help="uma frase sobre esta rodada (fica no histórico)")
    args = ap.parse_args()
    when = datetime.now().isoformat(timespec="minutes")

    proc = subprocess.run([sys.executable, str(ORACLE / "parity.py"), "--reais", "--json"], capture_output=True, text=True, encoding="utf-8")
    if proc.returncode:
        raise SystemExit("parity.py --reais falhou:\n" + proc.stdout[-2000:] + proc.stderr[-2000:])
    report = json.loads((ORACLE / "report-reais.json").read_text(encoding="utf-8"))
    cases = report["casos"]
    parts = bisect(cases)
    (HERE / "bisect-report.json").write_text(json.dumps({"quando": when, "casos": parts}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if not args.no_verify:
        subprocess.run([sys.executable, str(HERE / "verify.py"), "--codes"], capture_output=True, text=True, encoding="utf-8")
    verify = json.loads((HERE / "verify-report.json").read_text(encoding="utf-8")) if (HERE / "verify-report.json").exists() else None
    manifest = {("real-" + b["nome"]): b for b in json.loads((ORACLE / "builds" / "reais" / "manifesto.json").read_text(encoding="utf-8"))["builds"]}

    totals = report["totais"]
    causes = collections.defaultdict(lambda: {"campos": 0, "builds": set(), "por_campo": collections.Counter()})
    for case in cases:
        for row in case["campos"]:
            if row["estado"] in ("difere", "falta"):
                c = causes[cause_of(case, row, parts.get(case["caso"], {}))]
                c["campos"] += 1
                c["builds"].add(case["caso"])
                c["por_campo"][row["campo"]] += 1
    ranked = sorted(causes.items(), key=lambda kv: (-kv[1]["campos"], kv[0]))

    declared = collections.defaultdict(lambda: {"builds": set(), "linhas": collections.Counter()})
    for case in cases:
        for u in case["sem_modelo"]:
            d = declared[classify_unmodelled(u)]
            d["builds"].add(case["caso"])
            d["linhas"][re.sub(r"\s+", " ", u["what"])[:110]] += 1

    history_path = HERE / "rodadas.json"
    history = json.loads(history_path.read_text(encoding="utf-8")) if history_path.exists() else []
    history.append({"quando": when, "pob": report["pob"], "casos": len(cases), **totals,
                    "causas": [[k, v["campos"], len(v["builds"])] for k, v in ranked[:10]], "nota": args.nota})
    history_path.write_text(json.dumps(history, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    L: list[str] = []
    w = L.append
    measured = totals["ok"] + totals["difere"] + totals["falta"]
    w("# Builds reais: o motor contra o PoB")
    w("")
    w(f"Rodada de **{when.replace('T', ' ')}** (hora local), PoB {report['pob']}, dados do motor 1.0. "
      "Gerado por `python calc/tools/import/report.py`; não edite à mão.")
    w("")
    w("O que é medido: cada build é um XML do PoB. O PoB do Finder abre o arquivo e o motor o importa com `calc-import`; "
      "os dois calculam e os campos são comparados com a tolerância do teste de gabarito (0,5% ou 0,06). "
      "`falta` = o motor não escreveu o campo; `sem gabarito` = o PoB não devolveu o campo.")
    w("")
    w("## Placar agregado")
    w("")
    w(f"- Builds: **{len(cases)}**. Campos com gabarito: **{measured}** "
      f"(ok **{totals['ok']}** = {100 * totals['ok'] / max(measured, 1):.1f}%, difere **{totals['difere']}**, falta **{totals['falta']}**); "
      f"sem gabarito: {totals['sem gabarito']}.")
    full = sum(all(r["estado"] in ("ok", "sem gabarito") for r in c["campos"]) for c in cases)
    near = sum(all(r["estado"] in ("ok", "sem gabarito") or r["campo"] == "EffectiveMovementSpeedMod" for r in c["campos"]) for c in cases)
    w(f"- Builds com todos os campos ok: **{full}**; com todos ok fora `EffectiveMovementSpeedMod`: **{near}**.")
    w("")
    w("## Rodadas")
    w("")
    w("| Quando | Casos | ok | difere | falta | sem gabarito | Nota |")
    w("|---|---|---|---|---|---|---|")
    for h in history:
        w(f"| {h['quando'].replace('T', ' ')} | {h['casos']} | {h['ok']} | {h['difere']} | {h['falta']} | {h['sem gabarito']} | {h.get('nota', '')} |")
    w("")
    w("## Causas das diferenças")
    w("")
    w("Cada par (build, campo) que não fecha entra em **uma** causa, nesta ordem: (1) o que o próprio motor declara "
      "(campo sem módulo, skill principal que ele não calcula, custo não escrito); (2) a retirada de partes: a build é "
      "medida de novo, no PoB e no motor, sem uma parte por vez, e a causa é a parte cuja retirada fecha o campo. "
      "A soma das linhas é o total de campos em difere ou falta.")
    w("")
    w("| # | Causa | Campos | Builds | Campos mais atingidos |")
    w("|---|---|---|---|---|")
    for i, (name, c) in enumerate(ranked, 1):
        top = ", ".join(f"{f} {n}" for f, n in c["por_campo"].most_common(5))
        w(f"| {i} | {name} | {c['campos']} | {len(c['builds'])} | {top} |")
    w("")
    w("Builds e pistas de cada causa (pista = linha de `unmodelled` da parte em causa, com o número de builds; "
      "\"nenhuma\" quer dizer que o motor leu tudo sem avisar e mesmo assim o número difere):")
    w("")
    by_name = {c["caso"]: c for c in cases}
    for name, c in ranked:
        w(f"- **{name}** ({c['campos']} campos)")
        w(f"  - builds: {', '.join(sorted(b.replace('real-', '') for b in c['builds']))}")
        prefixes = []
        if "árvore" in name:
            prefixes.append("Tree:")
        if "itens" in name:
            prefixes += ["Item:", "Defence"]
        if "supports" in name:
            prefixes.append("Skill:Support")
        if "outros grupos" in name or "skill principal" in name or "custo" in name or "persiste" in name or "tudo retirado" in name:
            prefixes.append("Skill")
        hints = collections.Counter()
        for b_name in c["builds"]:
            seen = set()
            for u in by_name[b_name]["sem_modelo"]:
                if not any(u["source"].startswith(pre) for pre in prefixes) or "+5 to any Attribute" in u["what"]:
                    continue
                if u["source"].startswith("Skill:") and not u["source"].startswith("Skill:Support") and re.fullmatch(r"[a-z0-9_+%]+", u["what"]):
                    continue   # stat cru da skill: quase sempre visual
                key = re.sub(r"\s+", " ", u["what"])[:100]
                if key not in seen:
                    seen.add(key)
                    hints[key] += 1
        if prefixes:
            w("  - pistas: " + ("; ".join(f"`{h}` ({n})" for h, n in hints.most_common(8)) if hints else "nenhuma"))
        if "persiste" in name or "skill principal" in name or "tudo retirado" in name:
            skills = collections.Counter(", ".join(manifest.get(b_name, {}).get("skill_principal", ["?"])) for b_name in c["builds"])
            w("  - skill principal: " + "; ".join(f"{k} ({n})" for k, n in skills.most_common()))
    w("")
    w("### O que o motor declara como não modelado (`unmodelled`)")
    w("")
    w("Pistas para as causas acima. Uma linha aqui não prova diferença (muitos stats de skill são só visuais), e "
      "várias diferenças não têm linha nenhuma: o motor lê o modificador e não o aplica, sem avisar.")
    w("")
    w("| Tipo | Builds | Linhas distintas | Exemplos (vezes) |")
    w("|---|---|---|---|")
    for name, d in sorted(declared.items(), key=lambda kv: (-len(kv[1]["builds"]), kv[0])):
        ex = "; ".join(f"`{l}` ({n})" for l, n in d["linhas"].most_common(4))
        w(f"| {name} | {len(d['builds'])} | {len(d['linhas'])} | {ex} |")
    w("")
    silent = []
    for case in cases:
        bad = [r for r in case["campos"] if r["estado"] == "difere"]
        relevant = [u for u in case["sem_modelo"] if u["source"] != "Defence" and "+5 to any Attribute" not in u["what"]
                    and not (u["source"].startswith("Skill:") and re.fullmatch(r"[a-z0-9_+%]+", u["what"]))]
        if bad and not relevant:
            silent.append((case["caso"], [r["campo"] for r in bad]))
    if silent:
        w("Builds com campos em `difere` e **nenhuma** linha de `unmodelled` que os explique (fora stats visuais de skill):")
        w("")
        for name, fields in silent:
            w(f"- {name.replace('real-', '')}: {', '.join(fields)}")
        w("")
    w("## Placar por build")
    w("")
    w("| Build | Classe | Nível | Skill principal | Nós (1.0 / origem) | ok | difere | falta | Não fecham |")
    w("|---|---|---|---|---|---|---|---|---|")
    for case in cases:
        m = manifest.get(case["caso"], {})
        n = collections.Counter(r["estado"] for r in case["campos"])
        bad = [r["campo"] + ("*" if r["estado"] == "falta" else "") for r in case["campos"] if r["estado"] in ("difere", "falta")]
        nodes = f"{m.get('nos_1_0', '?')} / {m.get('nos_origem', '?')}"
        skill = ", ".join(m.get("skill_principal", [])) or "?"
        w(f"| {case['caso'].replace('real-', '')} | {m.get('classe', '?')} / {m.get('ascendencia', '?')} | {m.get('nivel', '?')} | {skill} | {nodes} "
          f"| {n['ok']} | {n['difere']} | {n['falta']} | {', '.join(bad)} |")
    w("")
    w("`*` = falta. A skill principal é a primeira gem do grupo `mainSocketGroup` do XML (nos Duelist é o Herald of "
      "Thunder que o autor deixou selecionado; no Knight é o Raise Shield).")
    w("")
    w("## Placar por campo")
    w("")
    w("| Campo | ok | difere | falta | sem gabarito | Erro relativo mediano (difere) | Pior |")
    w("|---|---|---|---|---|---|---|")
    by_field = collections.OrderedDict()
    for case in cases:
        for r in case["campos"]:
            by_field.setdefault(r["campo"], []).append((case["caso"], r))
    for field, rows in by_field.items():
        n = collections.Counter(r["estado"] for _, r in rows)
        errs = [(rel_error(r), name) for name, r in rows if rel_error(r) is not None]
        med = f"{100 * statistics.median(e for e, _ in errs):.1f}%" if errs else ""
        worst = max(errs, default=None)
        worst_text = f"{100 * worst[0]:.0f}% ({worst[1].replace('real-', '')})" if worst else ""
        w(f"| {field} | {n['ok']} | {n['difere']} | {n['falta']} | {n['sem gabarito']} | {med} | {worst_text} |")
    w("")
    w("## A diferença vem do importador?")
    w("")
    if verify:
        rows = verify["xmls"]
        real = [r for r in rows if "/builds/reais/" in r["arquivo"]]
        old = [r for r in rows if "/builds/reais/" not in r["arquivo"]]
        w(f"Conferência de {verify['quando'].replace('T', ' ')} (`python calc/tools/import/verify.py --codes`): para cada XML, a build "
          "importada é comparada com o que o PoB tem depois de abrir o mesmo arquivo: classe, ascendência, nível, nós "
          "alocados, item por slot, gems de cada grupo (nome, nível, qualidade, ligada), grupo principal e cada `<Input>` da config.")
        w("")
        w(f"- Builds dos casos (`oracle/builds/reais/`, salvas pelo PoB 0.27): **{sum(not r['problemas'] for r in real)} de {len(real)} iguais**.")
        w(f"- Os outros XMLs da máquina (`builds-teste/` e `oracle/builds/squire.xml`, quase todos salvos por versão antiga do PoB): "
          f"{sum(not r['problemas'] for r in old)} de {len(old)} iguais.")
        for r in rows:
            for p in r["problemas"]:
                w(f"  - `{r['arquivo']}`: {p}")
        regen = sum(bool(r.get("concedidos_diferentes") or r.get("grupos_criados_pelo_pob")) for r in rows)
        w(f"- Em {regen} XMLs o PoB refaz ou cria grupos de skill concedidos (item, nó, ataque básico) ao calcular; isso não é "
          "contado como diferença do importador (ver Limites).")
        codes = verify.get("codigos") or []
        if codes:
            w(f"- Código de importação (`*.codigo-pob.txt`): {sum(c['igual_ao_xml'] for c in codes)} de {len(codes)} dão a mesma build do XML ao lado.")
        w("")
    w("Limites conhecidos do importador (o motor recebe o que o XML guarda):")
    w("")
    w("- **Skills concedidas.** O PoB refaz os grupos com `source` (item, nó, ataque básico) a cada cálculo: cria os que "
      "faltam num XML antigo, funde grupos de versões antigas e limita o nível da skill pelo nível do personagem "
      "(um cajado com \"Grants Skill: Level 20 Firebolt\" num personagem de nível 15 usa o Firebolt no nível 5, e o XML "
      "guarda 20). O importador entrega os grupos como estão no XML e os lista em `Imported::granted_groups`; recriar e "
      "limitar é trabalho do motor. Nos casos daqui os XMLs foram salvos pelo PoB 0.27, então os grupos existem todos.")
    w("- **Item de base desconhecida.** O PoB deixa o slot vazio; o importador entrega o texto e o módulo de itens decide.")
    w("- **O que não cabe na `Build`** volta como aviso (lista abaixo), não some.")
    w("")
    warn = collections.Counter()
    for case in cases:
        for a in case.get("avisos", []):
            warn[re.sub(r"\d+", "N", a.split(":")[0])[:120]] += 1
    w("Avisos do importador nestas builds (tipo: ocorrências):")
    w("")
    for a, n in warn.most_common():
        w(f"- {a}: {n}")
    w("")
    w("## De onde vêm as builds")
    w("")
    w("`calc/oracle/builds/reais/*.xml`, feitas por `python calc/tools/import/make_real_builds.py` a partir de "
      "`builds-teste/` (só leitura) e de `oracle/builds/squire.xml`. O motor só tem a árvore 1.0 e quase todos os XMLs "
      "da máquina estão na 0.5, que o PoB 0.27 abre na árvore 0.5. Por isso cada build foi aberta no PoB com a árvore "
      "trocada para 1.0 (ficam os nós que existem e continuam ligados) e salva de novo pelo próprio PoB. Itens, gems, "
      "nível e config são os do original; a coluna \"Nós\" do placar diz quantos nós ficaram. "
      "Origem e sha1 de cada uma em `oracle/builds/reais/manifesto.json`.")
    w("")
    DOC.parent.mkdir(exist_ok=True)
    DOC.write_text("\n".join(L) + "\n", encoding="utf-8", newline="\n")
    print(f"{DOC.relative_to(CALC)}: {len(cases)} builds | " + " | ".join(f"{k}: {v}" for k, v in totals.items()))
    for i, (name, c) in enumerate(ranked[:10], 1):
        print(f"{i:2}. {c['campos']:3} campos, {len(c['builds']):2} builds: {name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
