"""Confere o Summon Squire do motor contra números medidos no jogo.

O PoB 0.27.0 não calcula o Squire, então o gabarito dele é o jogo. Este script roda o motor no caso real
(oracle/cases/50-minion-squire-real.json) com as medidas que você passar e imprime previsto x medido por campo.
Os três testes estão em calc/docs/squire.md, seção "Os 3 testes que mais destravam".

Uso (de qualquer pasta; passe só o que mediu):

  Teste 1, atributos de base (Squire sem nenhum item e sem nenhuma gem encaixada; painel dele):
    python calc/tools/minion/squire_check.py --nu-str 40 --nu-dex 30 --nu-int 30 --nu-nivel-gem 24
  Teste 2, Sturdy Ally (Strength do painel do Squire sem o nó 8791 e com ele; e o seu Strength com o nó):
    python calc/tools/minion/squire_check.py --str-sem-sturdy 515 --str-com-sturdy 1152 --str-jogador 637
  Teste 3, dano da Sunder na dica do Squire (uma faixa por linha de dano da dica; repita --sunder):
    python calc/tools/minion/squire_check.py --sunder 30000-52000 --sunder-skills 1 --sunder-rage 0 --sunder-infernal 0

  Os três juntos na mesma linha também valem. `--gravar` guarda os parâmetros de config que saíram das medidas em
  oracle/builds/squire-config.json; depois `python calc/tools/minion/make_squire_case.py` os põe no caso real.
  `--config '{"squireRage": 30}'` acrescenta qualquer chave de build.config à rodada.

Nada aqui inventa número: sem medida o campo sai só com o previsto, e o que o motor não escreve (Life sem
squireBaseLife, por exemplo) aparece como "não calculado".
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
DATA = CALC / "gamedata" / "1.0"
CASE = CALC / "oracle" / "cases" / "50-minion-squire-real.json"
SAVED = CALC / "oracle" / "builds" / "squire-config.json"
CLI = CALC / "target" / "release" / ("calc-cli.exe" if os.name == "nt" else "calc-cli")

# Inimigo sem defesa, para comparar com a dica da skill (a dica não tem inimigo).
NO_ENEMY = {"enemyArmour": 0, "enemyPhysicalReduction": 0, "enemyFireResist": 0, "enemyColdResist": 0, "enemyLightningResist": 0,
            "enemyChaosResist": 0}


def engine(build: dict) -> dict:
    if not CLI.exists():
        raise SystemExit(f"falta {CLI}: rode `cargo build --release` em calc/")
    proc = subprocess.run([str(CLI), "--data", str(DATA), "--build", "-"], input=json.dumps([build]), capture_output=True, text=True,
                          encoding="utf-8")
    if proc.returncode:
        raise SystemExit(f"calc-cli falhou: {proc.stderr.strip()}")
    return json.loads(proc.stdout)[0]


def squire(result: dict) -> dict:
    for m in result.get("minions", []):
        if m.get("name") == "Squire":
            return m.get("output", {})
    raise SystemExit("o motor não devolveu o ator Squire")


def attributes_from_gem(level: int, quality: int) -> float:
    """"Squire has {0} to all Attributes" no nível da gem (gamedata/skills.json) + 1 por 1% de qualidade."""
    stat_set = json.loads((DATA / "skills.json").read_text(encoding="utf-8"))["skills"]["SquireCompanionPlayer"]["stat_sets"][0]
    row = next((l for l in stat_set["levels"] if l["level"] == level), None)
    if row is None:
        raise SystemExit(f"nível {level} da gem Summon Squire fora de skills.json")
    return row["values"][stat_set["stats"].index("additional_all_attributes")] + quality


def span(text: str) -> tuple[float, float]:
    lo, _, hi = text.replace(",", "").partition("-")
    try:
        return float(lo), float(hi or lo)
    except ValueError:
        raise SystemExit(f"faixa de dano inválida: {text!r} (use MIN-MAX, ex.: 30000-52000)")


def fmt(v) -> str:
    if v is None:
        return "não calculado"
    return f"{v:,.2f}".rstrip("0").rstrip(".") if isinstance(v, float) else str(v)


class Table:
    def __init__(self) -> None:
        self.rows: list[tuple[str, str, object, object, str]] = []

    def add(self, test: str, field: str, predicted, measured=None, note: str = "") -> None:
        self.rows.append((test, field, predicted, measured, note))

    def show(self) -> None:
        print(f"{'teste':8} {'campo do motor':42} {'previsto':>14} {'medido':>14} {'diferença':>10}  nota")
        for test, field, predicted, measured, note in self.rows:
            diff = ""
            if isinstance(predicted, (int, float)) and isinstance(measured, (int, float)):
                diff = "igual" if abs(predicted - measured) < 0.5 else (f"{(predicted - measured) / measured * 100:+.1f}%" if measured else "medido 0")
            print(f"{test:8} {field:42} {fmt(predicted):>14} {fmt(measured) if measured is not None else '-':>14} {diff:>10}  {note}")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Squire: previsto pelo motor x medido no jogo", formatter_class=argparse.RawDescriptionHelpFormatter)
    g1 = ap.add_argument_group("teste 1: atributos de base (Squire sem item e sem gem encaixada)")
    for a in ("str", "dex", "int"):
        g1.add_argument(f"--nu-{a}", type=float, help=f"{a.capitalize()} do painel do Squire nu")
    g1.add_argument("--nu-nivel-gem", type=int, help="nível da gem Summon Squire na hora da medida (padrão: o do caso real)")
    g1.add_argument("--nu-qualidade", type=int, default=0, help="qualidade da gem na hora da medida (padrão 0)")
    for a in ("str", "dex", "int"):
        g1.add_argument(f"--painel-{a}", type=float, help=f"{a.capitalize()} do painel do Squire com o gear e as gems do caso real")
    g2 = ap.add_argument_group("teste 2: Sturdy Ally (nó 8791, 'Companions gain your Strength')")
    g2.add_argument("--str-sem-sturdy", type=float, help="Strength do painel do Squire sem o nó")
    g2.add_argument("--str-com-sturdy", type=float, help="Strength do painel do Squire com o nó")
    g2.add_argument("--str-jogador", type=float, help="o seu Strength do painel com o nó alocado")
    g3 = ap.add_argument_group("teste 3: dano da Sunder na dica do Squire")
    g3.add_argument("--sunder", action="append", default=[], metavar="MIN-MAX", help="faixa de dano de uma linha da dica (repita para cada linha)")
    g3.add_argument("--sunder-skills", type=float, default=1, help="skills diferentes que o Squire usou nos 8 s antes da leitura (padrão 1)")
    g3.add_argument("--sunder-rage", type=float, default=0, help="Rage do Squire na leitura (padrão 0)")
    g3.add_argument("--sunder-infernal", type=float, default=0, help="%% dos golpes fortalecidos pelo Infernal Cry na leitura (padrão 0)")
    ap.add_argument("--config", default="{}", help="JSON com chaves extras de build.config")
    ap.add_argument("--gravar", action="store_true", help=f"guarda os parâmetros medidos em {SAVED.relative_to(CALC)}")
    args = ap.parse_args()

    case = json.loads(CASE.read_text(encoding="utf-8"))[0]
    build = case["build"]
    comp = build["companions"][0]
    config = dict(build.get("config") or {})
    try:
        config.update(json.loads(args.config))
    except json.JSONDecodeError as e:
        raise SystemExit(f"--config não é JSON: {e}")
    measured_config: dict = {}
    table = Table()

    # Teste 1: base = painel nu − atributos do nível da gem.
    nude = {"Str": args.nu_str, "Dex": args.nu_dex, "Int": args.nu_int}
    if any(v is not None for v in nude.values()):
        level = args.nu_nivel_gem or comp["level"]
        from_gem = attributes_from_gem(level, args.nu_qualidade)
        for attr, panel in nude.items():
            if panel is not None:
                measured_config[f"squireBase{attr}"] = panel - from_gem
                print(f"teste 1: squireBase{attr} = {fmt(panel)} (painel nu) − {fmt(from_gem)} (gem nível {level}, qualidade {args.nu_qualidade}) = "
                      f"{fmt(panel - from_gem)}")
    # Teste 2: o ganho do nó tem de ser o Strength do dono.
    sturdy_gain = None
    if args.str_sem_sturdy is not None and args.str_com_sturdy is not None:
        sturdy_gain = args.str_com_sturdy - args.str_sem_sturdy
        if abs(sturdy_gain) < 0.5:
            measured_config["squireSturdyAlly"] = False
            print("teste 2: o Strength do Squire não mudou com o nó: squireSturdyAlly = false")
        else:
            print(f"teste 2: ganho do nó no Squire = {fmt(args.str_com_sturdy)} − {fmt(args.str_sem_sturdy)} = {fmt(sturdy_gain)}")
    config.update(measured_config)

    result = engine(dict(build, config=config))
    out = squire(result)
    player = result.get("output", {})
    for attr, flag in (("Str", args.painel_str), ("Dex", args.painel_dex), ("Int", args.painel_int)):
        base = config.get(f"squireBase{attr}")
        note = f"base {fmt(base)} (config squireBase{attr})" if base is not None else f"base contada 0: falta squireBase{attr}"
        table.add("1", f"minion.{attr}", out.get(attr), flag, note)
    table.add("2", "Str (jogador)", player.get("Str"), args.str_jogador, "o Strength que o nó empresta")
    table.add("2", "minion.StrFromOwner", out.get("StrFromOwner", 0.0), sturdy_gain,
              "ganho do nó no Squire" + ("" if config.get("squireSturdyAlly", True) else " (desligado na config)"))

    # Teste 3: a dica não tem inimigo nem crítico; o motor roda com o inimigo sem defesa e o crítico é tirado na conta.
    tooltip_config = dict(config, **NO_ENEMY, squireSkillsUsedRecently=args.sunder_skills, squireRage=args.sunder_rage,
                          squireInfernalCryUptime=args.sunder_infernal)
    tip = squire(engine(dict(build, config=tooltip_config)))
    average, crit, multi, hit = tip.get("AverageDamage"), tip.get("CritChance") or 0.0, tip.get("CritMultiplier") or 1.0, tip.get("HitChance") or 100.0
    no_crit = None
    if average is not None:
        no_crit = average / (1.0 + crit / 100.0 * (multi - 1.0)) / (hit / 100.0)
    measured_hit = None
    if args.sunder:
        spans = [span(t) for t in args.sunder]
        measured_hit = sum((lo + hi) / 2.0 for lo, hi in spans)
        print(f"teste 3: média da dica = soma de (mín + máx) / 2 de {len(spans)} linha(s) = {fmt(measured_hit)}")
    state = f"{fmt(args.sunder_skills)} skill(s) em 8 s, Rage {fmt(args.sunder_rage)}, Infernal Cry {fmt(args.sunder_infernal)}%"
    table.add("3", "minion.AverageDamage sem crítico", no_crit, measured_hit, f"inimigo sem defesa; {state}")
    table.add("3", "minion.AverageDamage", average, None, f"com crítico ({fmt(crit)}% × {fmt(multi)}), mesmas condições")
    table.add("3", "minion.Speed", tip.get("Speed"), None, "usos por segundo da Sunder")
    table.add("-", "minion.TotalDPS (config da rodada)", out.get("TotalDPS"), None, "inimigo padrão do motor; sem gabarito")
    print()
    table.show()

    pending = [u["what"] for u in result.get("unmodelled", []) if u.get("source", "").startswith("Squire") and "[pendente de teste no jogo]" in u.get("what", "")]
    if pending:
        print("\nainda pendente de teste no jogo (o motor não inventa):")
        for what in sorted(set(pending)):
            print("  -", what)
    if measured_config:
        print("\nparâmetros de build.config que saíram das medidas:")
        print(json.dumps(measured_config, ensure_ascii=False, indent=1))
        if args.gravar:
            saved = json.loads(SAVED.read_text(encoding="utf-8")) if SAVED.exists() else {}
            saved.update(measured_config)
            SAVED.write_text(json.dumps(saved, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
            print(f"gravado em {SAVED}; rode `python calc/tools/minion/make_squire_case.py` para levar ao caso real")
    elif args.gravar:
        print("\nnada a gravar: nenhuma medida virou parâmetro de config")


if __name__ == "__main__":
    main()
