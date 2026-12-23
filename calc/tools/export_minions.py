"""Gera calc/gamedata/<versão>/minions.json a partir do PoB instalado.

Uso: python calc/tools/export_minions.py [--pob <pasta src do PoB>] [--versao 1.0]
Fonte: Data/Minions.lua, Data/Spectres.lua e as tabelas de monstro de Data/Misc.lua.
Formato em CONTRATO.md, seção "Formatos".
"""
from __future__ import annotations

import argparse
import json
import re

import pob_dump as pd

MINION = {
    "name": "name", "life": "life", "damage": "damage", "damageSpread": "damage_spread", "attackTime": "attack_time",
    "attackRange": "attack_range", "accuracy": "accuracy", "critChance": "crit_chance", "armour": "armour",
    "evasion": "evasion", "energyShield": "energy_shield", "fireResist": "fire_resist", "coldResist": "cold_resist",
    "lightningResist": "lightning_resist", "chaosResist": "chaos_resist",
    "companionFireResist": "companion_fire_resist", "companionColdResist": "companion_cold_resist",
    "companionLightningResist": "companion_lightning_resist", "companionChaosResist": "companion_chaos_resist",
    "baseDamageIgnoresAttackSpeed": "base_damage_ignores_attack_speed", "baseMovementSpeed": "base_movement_speed",
    "spectreReservation": "spectre_reservation", "companionReservation": "companion_reservation", "limit": "limit",
    "monsterCategory": "monster_category", "monsterTags": "monster_tags", "weaponType1": "weapon_type1",
    "weaponType2": "weapon_type2", "skillList": "skill_list", "spawnLocation": "spawn_location",
}
# Data/Misc.lua: o que entra em minions.json. `characterConstants` já está em character.json e `gameConstants`
# em skills.json; o resto de Misc que não é de monstro (preço de respec etc.) fica de fora, listado em `source`.
MISC_CONSTANTS = {"monsterConstants": "monster_constants", "playerMinionIntrinsicStats": "player_minion_intrinsic_stats"}
MISC_BY_KEY = {"totemLifeMult": "totem_life_mult", "monsterVarietyLifeMult": "monster_variety_life_mult",
               "mapLevelLifeMult": "map_level_life_mult", "mapLevelBossLifeMult": "map_level_boss_life_mult",
               "mapLevelBossAilmentMult": "map_level_boss_ailment_mult"}
MISC_ELSEWHERE = {"characterConstants", "gameConstants"}

unknown: set[str] = set()


def snake(name: str) -> str:
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name).lower()


def minion(minion_id: str, raw: dict, spectre: bool, origin: str, flags: pd.Flags) -> dict:
    named = dict(raw)
    out: dict = {"id": minion_id, "file": origin, "spectre": spectre}
    for src, dst in MINION.items():
        if src in named:
            out[dst] = named.pop(src)
    out["mod_list"] = [pd.mod(m, flags) for m in named.pop("modList", [])]
    if "extraFlags" in named:
        out["extra_flags"] = pd.true_keys(named.pop("extraFlags"))
    if named:
        out["extra"] = pd.clean(named)
        unknown.update(named)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pob")
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    src = pd.pob_src(args.pob)
    raw = pd.dump(src, "minions")
    flags = pd.Flags(raw["flags"])

    pattern = r'^minions\["([^"]+)"\] = \{'
    files = {"Data/Minions.lua": "minions", "Data/Spectres.lua": "spectres"}
    pd.check_counts("minions", {f: len(raw[k]) for f, k in files.items()},
                    {f: pd.count_in_source(src / f, pattern) for f in files})

    # Como em Modules/Data.lua: os espectros entram na mesma tabela e, em id repetido, valem sobre os minions.
    minions = {i: minion(i, m, False, "Data/Minions.lua", flags) for i, m in raw["minions"].items()}
    overridden = sorted(set(raw["minions"]) & set(raw["spectres"]))
    for i, m in raw["spectres"].items():
        rec = minion(i, m, True, "Data/Spectres.lua", flags)
        rec.setdefault("limit", "ActiveSpectreLimit")  # Modules/Data.lua: spectre.limit = "ActiveSpectreLimit"
        minions[i] = rec

    misc = raw["misc"]
    tables, constants, by_key, skipped = {}, {}, {}, []
    for key, value in sorted(misc.items()):
        if key in MISC_CONSTANTS:
            constants[MISC_CONSTANTS[key]] = value
        elif key in MISC_BY_KEY:
            by_key[MISC_BY_KEY[key]] = ({str(i + 1): v for i, v in enumerate(value)} if isinstance(value, list)
                                        else value)
        elif re.fullmatch(r"(monster\w+|minionLevel)Table", key):
            tables[snake(key[:-len("Table")])] = value
        elif key not in MISC_ELSEWHERE:
            skipped.append(key)

    # Skills de minion que não existem em Data/Skills: dito no arquivo (o PoB tem a mesma checagem, desligada).
    skills_path = pd.CALC / "gamedata" / args.versao / "skills.json"
    missing_skills = None
    if skills_path.exists():
        known = set(json.loads(skills_path.read_text(encoding="utf-8"))["skills"])
        missing_skills = sorted({s for m in minions.values() for s in m.get("skill_list", []) if s not in known})

    head = {
        "source": {
            "pob_version": pd.pob_version(src),
            "minions": "PoB Data/Minions.lua e Data/Spectres.lua (executados com o LuaJIT do PoB)",
            "tables": "PoB Data/Misc.lua (DefaultMonsterStats.dat, MinionGemLevelScaling.dat): índice 0 = nível 1",
            "constants": "PoB Data/Misc.lua monsterConstants e playerMinionIntrinsicStats",
            "by_key": "PoB Data/Misc.lua (multiplicadores de vida por variedade de monstro, totem e nível de mapa)",
            "misc_fora_deste_arquivo": sorted(MISC_ELSEWHERE) + skipped,
            "gerado_por": "calc/tools/export_minions.py",
        },
        "counts": {"minions": len(minions), "from_minions_lua": len(raw["minions"]),
                   "from_spectres_lua": len(raw["spectres"]), "overridden_by_spectre": overridden,
                   "duplicated_in_source": dict(pd.DUPLICATES)},
        "missing": {"minion_skills": missing_skills},
        "tables": tables,
        "constants": constants,
        "by_key": by_key,
    }
    pd.write(pd.CALC / "gamedata" / args.versao / "minions.json", head, {"minions": minions})
    if unknown:
        print(f"aviso: campos sem nome próprio em minion (foram para extra): {sorted(unknown)}")
    if missing_skills:
        print(f"aviso: {len(missing_skills)} skills de minion fora de Data/Skills (lista em missing.minion_skills)")


if __name__ == "__main__":
    main()
