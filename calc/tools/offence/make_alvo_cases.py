"""Monta oracle/cases/54-estados-do-alvo.json: os debuffs do inimigo (config do PoB) no jogador e num minion.

Uso: python calc/tools/offence/make_alvo_cases.py. Gabarito: PoB 0.27.0, sem nada escrito à mão. O motor não lê
`customMods`: recebe a mesma linha em `mods`.

Fora daqui, de propósito: o minion com a armadura toda quebrada. O PoB soma o efeito duas vezes nele (o trecho roda
no jogador e no minion, no mesmo inimigo); o motor soma uma. Prova em crates/calc-engine/tests/alvo.rs.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "minion"))
from make_cases2 import DAMAGE, SPIRIT, build, gems  # noqa: E402

CALC = Path(__file__).resolve().parents[2]
MACE = {"slot": "Weapon 1", "text": "Rarity: Normal\nFelled Greatclub\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}
BROKEN = "conditionEnemyArmourBroken"
BREAKS = "Break Armour equal to 10% of Hit Damage dealt"


def mod(stat: str, kind: str, value: float = 1, when: list | None = None) -> dict:
    m = {"stat": stat, "kind": kind, "value": value, "source": "Custom"}
    return {**m, "when": when} if when else m


STATES = {
    "quebra": ({BROKEN: True}, [BREAKS], []),
    "quebra-normal": ({BROKEN: True, "enemyIsBoss": "None"}, [BREAKS], []),
    "quebra-efeito": ({BROKEN: True}, [BREAKS, "40% increased effect of Fully Broken Armour"], [mod("FullyBrokenArmourEffect", "inc", 40)]),
    "quebra-fogo": ({BROKEN: True}, [BREAKS, "Fully Broken Armour you inflict also increases Fire Damage Taken from Hits"],
                    [mod("ArmourBreakFireDamageTaken", "flag")]),
    "quebra-todo-dano": ({BROKEN: True}, [BREAKS, "Fully Broken Armour you inflict increases all Damage Taken from Hits instead"],
                         [mod("FullyBrokenArmourIncreasesAllDamageFromHits", "flag")]),
    "quebra-abaixo-de-zero": ({BROKEN: True}, [BREAKS, "You can Break Enemy Armour to below 0"], [mod("CanArmourBreakBelowZero", "flag")]),
    "quebra-parcial": ({BROKEN: True, "multiplierArmourBreak": 150, "enemyArmour": 200}, [BREAKS], []),
    "armadura-zero": ({"enemyArmour": 0}, [], []),
    "intimidated": ({"conditionEnemyIntimidated": True}, [], []),
    "unnerved": ({"conditionEnemyUnnerved": True}, [], []),
    "crushed": ({"conditionEnemyCrushed": True}, [], []),
    "maimed": ({"conditionEnemyMaimed": True, "enemyIsBoss": "None"}, [], []),
    "shocked": ({"conditionEnemyShocked": True}, [], []),
    "low-life": ({"conditionEnemyLowLife": True}, ["50% increased Damage with Hits against Enemies that are on Low Life"],
                 [mod("Damage", "inc", 50, [{"mod_flag": "Hit"}, {"enemy_flag": "LowLife"}])]),
    "tudo": ({BROKEN: True, "conditionEnemyIntimidated": True, "conditionEnemyShocked": True}, [BREAKS], []),
}


def cases() -> list[dict]:
    out = []
    for name, (config, lines, own) in STATES.items():
        for who, skills, mods, items, extra in (
            ("ataque", gems([("Boneshatter", 14)]), None, [MACE], []),
            ("spell", gems([("Fireball", 14)]), None, [], []),
            ("minion", gems([("Skeletal Warrior", 14)]), [SPIRIT], [], ["+300 to Spirit"]),
        ):
            if who == "minion" and config.get(BROKEN) and "multiplierArmourBreak" not in config:
                continue
            b = build("Witch" if who != "ataque" else "Warrior", 70, skills, [*(mods or []), *own] or None, [*lines, *extra] or None, items=items)
            b.setdefault("config", {}).update(config)
            out.append({"name": f"alvo-{name}-{who}", "nota": f"{config} com {lines or 'nenhuma linha'}", "build": b,
                        "fields": ["Str"] if who == "minion" else DAMAGE + ["CombinedDPS"], "minion_fields": DAMAGE if who == "minion" else []})
    return out


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    path = CALC / "oracle" / "cases" / "54-estados-do-alvo.json"
    path.write_text(json.dumps(cases(), ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{path.name}: {len(cases())} casos")
