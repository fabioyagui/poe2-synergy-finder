"""Gera calc/gamedata/<versão>/monster.json: tabelas de monstro por nível e os "magic numbers" de defesa do PoB.

Uso: python calc/tools/export_monster.py [--pob <pasta src do PoB>] [--versao 1.0]
Dono: parte Defesas. Nada é digitado à mão: tudo sai de `Data/Misc.lua` (tabelas de DefaultMonsterStats.dat,
gameConstants, monsterConstants) e de `Modules/Data.lua` (`data.misc`, com as referências resolvidas).

Formato:
  tables     {"accuracy"|"evasion"|"armour"|"damage"|"life"|"ally_life"|"ailment_threshold": [valor no nível 1, 2, ...]}
  misc       `data.misc` do PoB, pela chave original (ResistFloor, MaxResistCap, ArmourRatio, pinnacleBossDPSMult...);
             só as entradas numéricas que se resolvem
  game       `data.gameConstants` (DefaultMaxEvadeChancePercent, BasePercentDamageDeflected...)
  monster    `data.monsterConstants` (base_critical_hit_damage_bonus...)
  source     de onde cada parte veio
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

CALC = Path(__file__).resolve().parents[1]

TABLES = {"accuracy": "monsterAccuracyTable", "evasion": "monsterEvasionTable", "armour": "monsterArmourTable",
          "damage": "monsterDamageTable", "life": "monsterLifeTable", "ally_life": "monsterAllyLifeTable",
          "ailment_threshold": "monsterAilmentThresholdTable"}


def pob_src(arg: str | None) -> Path:
    if arg:
        return Path(arg)
    cfg = json.loads((CALC.parent / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    return Path(cfg["pob_src_path"])


def lua_block(text: str, start: str) -> str:
    i = text.index(start)
    return text[i:text.index("\n}", i)]


def constants(misc: str, name: str) -> dict[str, float]:
    return {k: float(v) for k, v in re.findall(r'\["([^"]+)"\]\s*=\s*(-?[\d.]+),', lua_block(misc, f"data.{name} = {{"))}


def magic_numbers(data_lua: str, groups: dict[str, dict[str, float]]) -> dict[str, float]:
    """`data.misc = { Nome = expressão, ... }`: troca data.<grupo>["chave"] pelo número e calcula a conta."""
    out = {}
    for name, expr in re.findall(r"^\t(\w+)\s*=\s*([^,\n]+),", lua_block(data_lua, "data.misc = {"), flags=re.M):
        expr = expr.split("--")[0].strip()

        def ref(m):
            value = groups.get(m.group(1), {}).get(m.group(2))
            return repr(value) if value is not None else "?"

        resolved = re.sub(r'data\.(\w+)\["([^"]+)"\]', ref, expr)
        if re.fullmatch(r"[\d.\s+\-*/()]+", resolved):
            out[name] = float(eval(resolved, {"__builtins__": {}}))  # só números e operadores (conferido acima)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pob")
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    src = pob_src(args.pob)
    misc = (src / "Data" / "Misc.lua").read_text(encoding="utf-8")
    data_lua = (src / "Modules" / "Data.lua").read_text(encoding="utf-8")

    tables = {}
    for key, name in TABLES.items():
        m = re.search(rf"^data\.{name} = \{{([^}}]*)\}}", misc, flags=re.M)
        if not m:
            raise SystemExit(f"Data/Misc.lua: não achei {name}")
        tables[key] = [float(v) for v in re.findall(r"-?[\d.]+", m.group(1))]
    groups = {g: constants(misc, g) for g in ("gameConstants", "characterConstants", "monsterConstants",
                                              "playerMinionIntrinsicStats")}
    value = {
        "tables": tables,
        "misc": magic_numbers(data_lua, groups),
        "game": groups["gameConstants"],
        "monster": groups["monsterConstants"],
        "source": {"tables": f"PoB {src.parent.name} Data/Misc.lua (DefaultMonsterStats.dat)",
                   "misc": f"PoB {src.parent.name} Modules/Data.lua data.misc",
                   "game": f"PoB {src.parent.name} Data/Misc.lua gameConstants",
                   "monster": f"PoB {src.parent.name} Data/Misc.lua monsterConstants"},
    }
    out = CALC / "gamedata" / args.versao
    out.mkdir(parents=True, exist_ok=True)
    path = out / "monster.json"
    path.write_text(json.dumps(value, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{path.relative_to(CALC)}: {path.stat().st_size} bytes, {len(value['misc'])} magic numbers")


if __name__ == "__main__":
    main()
