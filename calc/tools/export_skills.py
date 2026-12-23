"""Gera calc/gamedata/<versão>/skills.json e skill_texts.json a partir do PoB instalado.

Uso: python calc/tools/export_skills.py [--pob <pasta src do PoB>] [--versao 1.0]
Fonte: Data/Skills/*.lua, Data/Gems.lua, Data/Costs.lua, Data/Misc.lua (gameConstants) e
Data/StatDescriptions/ (textos dos stats de skill). Formato em CONTRATO.md, seção "Formatos".
"""
from __future__ import annotations

import argparse
import os
import tempfile
from pathlib import Path

import pob_dump as pd

SKILL_FILES = ["act_str", "act_dex", "act_int", "other", "minion", "spectre", "sup_str", "sup_dex", "sup_int"]

# nome no PoB -> nome no JSON. O que não estiver aqui vai para `extra` e é avisado na saída.
SKILL_PLAIN = {
    "name": "name", "baseTypeName": "base_type_name", "description": "description", "color": "color",
    "hidden": "hidden", "support": "support", "fromTree": "from_tree", "fromItem": "from_item", "legacy": "legacy",
    "isLineage": "is_lineage", "isTrigger": "is_trigger", "cannotBeSupported": "cannot_be_supported",
    "ignoreMinionTypes": "ignore_minion_types", "grantsThornsDamage": "grants_thorns_damage",
    "minionHasItemSet": "minion_has_item_set", "castTime": "cast_time", "skillTotemId": "skill_totem_id",
    "gemFamily": "gem_family", "minionList": "minion_list", "requireSkillTypes": "require_skill_types",
    "excludeSkillTypes": "exclude_skill_types", "addSkillTypes": "add_skill_types",
}
SKILL_SETS = {"skillTypes": "skill_types", "weaponTypes": "weapon_types", "minionSkillTypes": "minion_skill_types",
              "minionUses": "minion_uses", "addFlags": "add_flags"}
# Sem uso no cálculo: ficam em `extra`, sem aviso.
SKILL_EXTRA = {"icon", "flavourText"}
LEVEL = {
    "levelRequirement": "level_requirement", "critChance": "crit_chance", "baseMultiplier": "base_multiplier",
    "attackSpeedMultiplier": "attack_speed_multiplier", "attackTime": "attack_time",
    "additionalAttackTime": "additional_attack_time", "cooldown": "cooldown", "storedUses": "stored_uses",
    "manaMultiplier": "mana_multiplier", "reservationMultiplier": "reservation_multiplier",
    "spiritReservationFlat": "spirit_reservation_flat", "damageEffectiveness": "damage_effectiveness",
    "PvPDamageMultiplier": "pvp_damage_multiplier", "cost": "cost",
}
SET_PLAIN = {
    "label": "label", "baseEffectiveness": "base_effectiveness", "incrementalEffectiveness": "incremental_effectiveness",
    "damageIncrementalEffectiveness": "damage_incremental_effectiveness",
    "statDescriptionScope": "stat_description_scope", "infoMessage": "info_message", "stats": "stats",
    "notMinionStat": "not_minion_stat",
}
SET_LEVEL = {"actorLevel": "actor_level", "baseMultiplier": "base_multiplier", "critChance": "crit_chance",
             "statInterpolation": "interpolation"}
GEM = {
    "name": "name", "baseTypeName": "base_type_name", "gameId": "game_id", "variantId": "variant_id",
    "grantedEffectId": "granted_effect_id", "gemType": "gem_type", "tagString": "tag_string", "reqStr": "req_str",
    "reqDex": "req_dex", "reqInt": "req_int", "Tier": "tier", "naturalMaxLevel": "natural_max_level",
    "gemFamily": "gem_family", "weaponRequirements": "weapon_requirements",
    "grantedEffectDisplayOrder": "granted_effect_display_order", "secondaryEffectName": "secondary_effect_name",
}

unknown: dict[str, set[str]] = {}


def rest(where: str, named: dict, out: dict, quiet: set[str] = frozenset()) -> None:
    """O que sobrou sem nome conhecido: guarda em `extra` (dado) e anota para o aviso."""
    data = {k: pd.clean(v) for k, v in named.items() if not pd.has_fn(v)}
    if data:
        out["extra"] = data
    loud = set(data) - set(quiet)
    if loud:
        unknown.setdefault(where, set()).update(loud)


def stat_values(pairs: list) -> list[dict]:
    """`{ "stat_id", valor, {...} }` -> {"id", "value"[, "extra"]}. O PoB não usa o terceiro elemento."""
    out = []
    for p in pairs:
        row = {"id": p[0], "value": p[1]}
        if len(p) > 2 and p[2]:
            row["extra"] = p[2]
        if len(p) > 3:
            raise ValueError(f"stat com mais de 3 elementos: {p}")
        out.append(row)
    return out


def stat_map(raw, flags: pd.Flags) -> dict:
    out = {}
    if isinstance(raw, list):
        if raw:
            raise ValueError("statMap em forma de lista")
        return out
    for stat, entry in raw.items():
        mods, named = pd.split(entry)
        row: dict = {"mods": []}
        for m in mods:
            if isinstance(m, dict) and "name" in m:
                row["mods"].append(pd.mod(m, flags))
            else:  # grupo de mods (Modules/Data.lua aceita); até a 0.27.0 nenhum arquivo usa
                group, _ = pd.split(m)
                row["mods"].extend(pd.mod(g, flags) for g in group)
        for k in ("div", "mult"):
            if k in named:
                row[k] = named.pop(k)
        if named:
            row["extra"] = pd.clean(named)
        out[stat] = row
    return out


def stat_set(skill_id: str, index: int, raw: dict, flags: pd.Flags, logic: list[str]) -> dict:
    named = dict(raw)
    out: dict = {}
    for src, dst in SET_PLAIN.items():
        if src in named:
            out[dst] = named.pop(src)
    out.setdefault("stats", [])
    # Mapa, não conjunto: há `hit = false` (a skill desliga a flag que os tipos dariam).
    out["base_flags"] = dict(named.pop("baseFlags", []) or {})
    out["constant_stats"] = stat_values(named.pop("constantStats", []))
    levels = []
    for level, row in sorted(pd.keyed(named.pop("levels", [])).items()):
        values, extra = pd.split(row)
        if len(values) > len(out["stats"]):
            raise ValueError(f"{skill_id} statSet {index} nível {level}: mais valores que stats")
        lv: dict = {"level": level, "values": values}
        for src, dst in SET_LEVEL.items():
            if src in extra:
                lv[dst] = extra.pop(src)
        if extra:
            raise ValueError(f"{skill_id} statSet {index} nível {level}: campo novo {sorted(extra)}")
        levels.append(lv)
    out["levels"] = levels
    if "statMap" in named:
        out["stat_map"] = stat_map(named.pop("statMap"), flags)
    if "baseMods" in named:
        out["base_mods"] = [pd.mod(m, flags) for m in named.pop("baseMods")]
    logic.extend(f"statSets[{index}].{k}" for k, v in named.items() if pd.has_fn(v))
    rest("statSet", named, out)
    return out


def skill(skill_id: str, raw: dict, origin: str, flags: pd.Flags) -> dict:
    named = dict(raw)
    out: dict = {"id": skill_id, "file": origin}
    for src, dst in SKILL_PLAIN.items():
        if src in named:
            out[dst] = named.pop(src)
    for src, dst in SKILL_SETS.items():
        if src in named:
            out[dst] = pd.true_keys(named.pop(src))
    for src, dst in (("qualityStats", "quality_stats"), ("altQualityStats", "alt_quality_stats")):
        stats = stat_values(named.pop(src, []))
        if stats:
            out[dst] = stats
    levels = []
    for level, row in sorted(pd.keyed(named.pop("levels", [])).items()):
        row = dict(row) if isinstance(row, dict) else {}
        lv: dict = {"level": level}
        for src, dst in LEVEL.items():
            if src in row:
                lv[dst] = row.pop(src)
        if row:
            raise ValueError(f"{skill_id} nível {level}: campo novo {sorted(row)}")
        levels.append(lv)
    out["levels"] = levels
    logic = [k for k, v in named.items() if pd.is_fn(v)]
    out["stat_sets"] = [stat_set(skill_id, i + 1, s, flags, logic) for i, s in enumerate(named.pop("statSets", []))]
    if "statMap" in named:  # hoje só existe nos statSets; se aparecer na skill, sai igual
        out["stat_map"] = stat_map(named.pop("statMap"), flags)
    if "baseMods" in named:
        out["base_mods"] = [pd.mod(m, flags) for m in named.pop("baseMods")]
    logic.extend(k for k, v in named.items() if not pd.is_fn(v) and pd.has_fn(v))
    if logic:
        out["has_custom_logic"] = sorted(set(logic))
    rest("skill", named, out, SKILL_EXTRA)
    return out


def gem(gem_id: str, raw: dict) -> dict:
    named = dict(raw)
    out: dict = {"id": gem_id}
    for src, dst in GEM.items():
        if src in named:
            out[dst] = named.pop(src)
    out["tags"] = pd.true_keys(named.pop("tags", []))
    for prefix, dst in (("additionalGrantedEffectId", "additional_granted_effect_ids"),
                        ("additionalStatSet", "additional_stat_sets")):
        ids = []
        while f"{prefix}{len(ids) + 1}" in named:
            ids.append(named.pop(f"{prefix}{len(ids) + 1}"))
        if ids:
            out[dst] = ids
    rest("gem", named, out)
    return out


def texts(src: Path, scopes: set[str]) -> tuple[dict, dict]:
    """Textos dos stats (Data/StatDescriptions) dos escopos usados pelas skills, com a cadeia `parent`."""
    fd, listing = tempfile.mkstemp(prefix="pob-escopos-", suffix=".txt")
    os.close(fd)
    try:
        Path(listing).write_text("\n".join(sorted(scopes)) + "\n", encoding="utf-8")
        raw = pd.dump(src, "texts", listing)
    finally:
        os.unlink(listing)
    out = {}
    for name, scope in raw["scopes"].items():
        entries = []
        for index, entry in sorted((int(k), v) for k, v in scope.items() if k.isdigit()):
            langs, named = pd.split(entry)
            if len(langs) > 1:
                raise ValueError(f"{name}[{index}]: esperava 1 idioma, vieram {len(langs)}")
            variants = []
            for v in (langs[0] if langs else []):  # sem idioma = stat conhecido e sem texto
                handlers, fields = pd.split(v)
                row = {"limit": fields.pop("limit", []), "text": fields.pop("text", "")}
                if handlers:
                    row["handlers"] = handlers
                if fields:
                    row["extra"] = pd.clean(fields)
                variants.append(row)
            row = {"stats": named.pop("stats", []), "variants": variants}
            if named:
                row["extra"] = pd.clean(named)
            entries.append(row)
        rec = {"file": raw["files"][name], "entries": entries}
        if "parent" in scope:
            rec["parent"] = scope["parent"]
        out[name] = rec
    return out, raw["files"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pob")
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    src = pd.pob_src(args.pob)
    version = pd.pob_version(src)
    raw = pd.dump(src, "skills")
    flags = pd.Flags(raw["flags"])

    pd.check_counts("skills", raw["counts"], {f"Data/Skills/{f}.lua": pd.count_in_source(
        src / "Data" / "Skills" / f"{f}.lua", r'^skills\["([^"]+)"\] = \{') for f in SKILL_FILES})
    gems_in_text = pd.count_in_source(src / "Data" / "Gems.lua", r'^\t\["([^"]+)"\] = \{')
    if gems_in_text != len(raw["gems"]):
        raise SystemExit(f"Gems.lua: {len(raw['gems'])} no dump, {gems_in_text} no texto")

    skills = {i: skill(i, s, raw["origin"][i], flags) for i, s in raw["skills"].items()}
    gems = {i: gem(i, g) for i, g in raw["gems"].items()}

    # Referências que não fecham dentro dos dados: ficam ditas no arquivo, não escondidas.
    missing_effects = sorted({e for g in gems.values()
                              for e in [g["granted_effect_id"], *g.get("additional_granted_effect_ids", [])]
                              if e not in skills})
    logic = sorted(i for i, s in skills.items() if s.get("has_custom_logic"))

    head = {
        "source": {
            "pob_version": version,
            "skills": "PoB Data/Skills/{" + ",".join(SKILL_FILES) + "}.lua (executados com o LuaJIT do PoB)",
            "gems": "PoB Data/Gems.lua",
            "costs": "PoB Data/Costs.lua",
            "game_constants": "PoB Data/Misc.lua gameConstants (GameConstants.dat)",
            "skill_type_ids": "PoB Data/Global.lua SkillType (ActiveSkillType.dat)",
            "gerado_por": "calc/tools/export_skills.py",
        },
        "counts": {"skills": len(skills), "supports": sum(1 for s in skills.values() if s.get("support")),
                   "gems": len(gems), "by_file": raw["counts"], "with_custom_logic": len(logic),
                   "duplicated_in_source": dict(pd.DUPLICATES)},
        "missing": {"gem_granted_effects": missing_effects},
        "skill_type_ids": raw["skillTypeIds"],
        "costs": [{"resource": c["Resource"], "stat": c["Stat"], "divisor": c["Divisor"],
                   "resource_string": c["ResourceString"]} for c in raw["costs"]],
        "game_constants": raw["gameConstants"],
    }
    out = pd.CALC / "gamedata" / args.versao
    pd.write(out / "skills.json", head, {"skills": skills, "gems": gems})

    scopes = {s["stat_description_scope"] for sk in skills.values() for s in sk["stat_sets"]
              if s.get("stat_description_scope")}
    scope_texts, files = texts(src, scopes)
    pd.write(out / "skill_texts.json", {
        "source": {"pob_version": version, "scopes": "PoB Data/StatDescriptions/ (escopos citados em "
                   "statDescriptionScope das skills, mais a cadeia parent)", "gerado_por": "calc/tools/export_skills.py"},
        "counts": {"scopes": len(scope_texts), "entries": sum(len(s["entries"]) for s in scope_texts.values())},
    }, {"scopes": scope_texts})

    for where, keys in sorted(unknown.items()):
        print(f"aviso: campos sem nome próprio em {where} (foram para extra): {sorted(keys)}")
    print(f"skills com lógica em Lua (has_custom_logic): {len(logic)}")
    if missing_effects:
        print(f"aviso: gems apontam para efeitos fora de Data/Skills: {missing_effects}")


if __name__ == "__main__":
    main()
