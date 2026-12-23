"""Gera calc/gamedata/<versão>/items.json a partir do PoB instalado.

Uso: python calc/tools/export_items.py [--pob <pasta src do PoB>] [--versao 1.0]
Fonte: Data/Bases/*.lua (bases), os Mod*.lua que o PoB carrega em data.itemMods (afixos, corrupções, joias,
runas e afins) e Data/RenamedBases_1_0.lua. Formato em CONTRATO.md, seção "Formatos".
"""
from __future__ import annotations

import argparse
import re

import pob_dump as pd

BASE_FILES = ["axe", "bow", "claw", "coin", "crossbow", "dagger", "fishing", "flail", "focus", "mace", "spear", "staff",
              "sceptre", "sword", "talisman", "wand", "body", "gloves", "helmet", "boots", "shield", "quiver", "amulet",
              "ring", "belt", "jewel", "flask", "incursionlimb", "traptool"]
BASE_PLAIN = {"name": "name", "type": "type", "subType": "sub_type", "quality": "quality", "socketLimit": "socket_limit",
              "hidden": "hidden", "spirit": "spirit", "charmLimit": "charm_limit", "variantList": "variant_list",
              "grantedSkillsHaveNoReservation": "granted_skills_have_no_reservation",
              "implicitModTypes": "implicit_mod_types"}
# Sub-tabelas de uma base: as chaves viram snake_case (PhysicalMin -> physical_min). As conhecidas têm campo
# próprio nos tipos Rust; chave nova sai igual no JSON e é avisada.
BASE_PARTS = {
    "weapon": {"physical_min", "physical_max", "fire_min", "fire_max", "cold_min", "cold_max", "lightning_min",
               "lightning_max", "chaos_min", "chaos_max", "crit_chance_base", "attack_rate_base", "range",
               "reload_time_base"},
    "armour": {"armour", "evasion", "energy_shield", "ward", "block_chance", "movement_penalty"},
    "flask": {"life", "mana", "duration", "charges_used", "charges_max"},
    "charm": {"duration", "charges_used", "charges_max", "buff"},
    "req": {"level", "str", "dex", "int"},
}
MOD_PLAIN = {"type": "kind", "affix": "affix", "group": "group", "level": "level", "statOrder": "stat_order",
             "modTags": "mod_tags", "tags": "tags", "nodeType": "node_type", "unscalable": "unscalable"}
RUNE_PLAIN = {"type": "kind", "levelReq": "level_req", "localMod": "local_mod", "statOrder": "stat_order",
              "limit": "limit", "limitId": "limit_id", "isSocketBound": "is_socket_bound",
              "canSocketInChakraSlots": "can_socket_in_chakra_slots",
              "canSocketInCorruptedSanctified": "can_socket_in_corrupted_sanctified",
              "canSocketInJewellery": "can_socket_in_jewellery", "canSocketInUniqueItems": "can_socket_in_unique_items"}

unknown: dict[str, set[str]] = {}


def snake(name: str) -> str:
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name).lower()


def leftovers(where: str, named: dict, out: dict) -> None:
    if named:
        out["extra"] = pd.clean(named)
        unknown.setdefault(where, set()).update(named)


def trade_hashes(raw) -> dict:
    return {} if isinstance(raw, list) else {k: v for k, v in raw.items()}


def base(base_id: str, raw: dict, origin: str) -> dict:
    named = dict(raw)
    out: dict = {"id": base_id, "file": origin}
    for src, dst in BASE_PLAIN.items():
        if src in named:
            out[dst] = named.pop(src)
    out["tags"] = pd.true_keys(named.pop("tags", []))
    implicit = named.pop("implicit", None)
    if implicit is not None:
        out["implicit"] = implicit.split("\n")
    for part, known in BASE_PARTS.items():
        if part in named:
            table = named.pop(part)
            # `armour = { }` existe (base sem valores): fica o objeto vazio, para dizer que é armadura.
            fields = {snake(k): pd.clean(v) for k, v in (table.items() if isinstance(table, dict) else [])}
            new = set(fields) - known
            if new:
                unknown.setdefault(f"base.{part}", set()).update(new)
            out[part] = fields
    leftovers("base", named, out)
    return out


def item_mod(mod_id: str, raw: dict) -> dict:
    lines, named = pd.split(raw)
    out: dict = {"id": mod_id}
    for src, dst in MOD_PLAIN.items():
        if src in named:
            out[dst] = named.pop(src)
    out["lines"] = lines
    keys, vals = named.pop("weightKey", []), named.pop("weightVal", [])
    if len(keys) != len(vals):
        raise ValueError(f"{mod_id}: weightKey e weightVal de tamanhos diferentes")
    if keys:
        out["weights"] = [[k, v] for k, v in zip(keys, vals)]
    hashes = trade_hashes(named.pop("tradeHashes", []))
    if hashes:
        out["trade_hashes"] = hashes
    leftovers("mod", named, out)
    return out


def rune(name: str, raw: dict) -> dict:
    slots = {}
    for slot, entry in raw.items():
        lines, named = pd.split(entry)
        row: dict = {"lines": lines}
        for src, dst in RUNE_PLAIN.items():
            if src in named:
                row[dst] = named.pop(src)
        if "bonded" in named:
            b_lines, b_named = pd.split(named.pop("bonded"))
            bonded = {"lines": b_lines, "stat_order": b_named.pop("statOrder", [])}
            leftovers("rune.bonded", b_named, bonded)
            row["bonded"] = bonded
        hashes = trade_hashes(named.pop("tradeHashes", []))
        if hashes:
            row["trade_hashes"] = hashes
        leftovers("rune", named, row)
        slots[slot] = row
    return {"name": name, "slots": slots}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pob")
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    src = pd.pob_src(args.pob)
    raw = pd.dump(src, "items")

    pd.check_counts("bases", raw["counts"], {f"Data/Bases/{f}.lua": pd.count_in_source(
        src / "Data" / "Bases" / f"{f}.lua", r'^itemBases\["([^"]+)"\] = \{') for f in BASE_FILES})
    mod_counts = {d: len(m) for d, m in raw["mods"].items()}
    pd.check_counts("mods", {raw["modFiles"][d]: n for d, n in mod_counts.items()},
                    {f: pd.count_in_source(src / f, r'^\t\["([^"]+)"\] = \{') for f in raw["modFiles"].values()})

    bases = {i: base(i, b, raw["origin"][i]) for i, b in raw["bases"].items()}
    mods = {}
    for domain, table in sorted(raw["mods"].items()):
        if domain == "Runes":
            continue
        for mod_id, m in (table.items() if isinstance(table, dict) else []):
            rec = item_mod(mod_id, m)
            rec["domain"] = domain
            # O mesmo id pode existir em mais de um arquivo: a chave leva o domínio.
            mods[f"{domain}:{mod_id}"] = rec
    runes = {name: rune(name, r) for name, r in raw["mods"]["Runes"].items()}

    by_type: dict[str, int] = {}
    for b in bases.values():
        by_type[b["type"]] = by_type.get(b["type"], 0) + 1
    head = {
        "source": {
            "pob_version": pd.pob_version(src),
            "bases": "PoB Data/Bases/{" + ",".join(BASE_FILES) + "}.lua (executados com o LuaJIT do PoB)",
            "mods": {d: "PoB " + f for d, f in sorted(raw["modFiles"].items()) if d != "Runes"},
            "runes": "PoB Data/ModRunes.lua",
            "renamed_bases": "PoB Data/RenamedBases_1_0.lua",
            "gerado_por": "calc/tools/export_items.py",
        },
        "counts": {"bases": len(bases), "bases_by_file": raw["counts"], "bases_by_type": by_type, "mods": len(mods),
                   "mods_by_domain": {d: n for d, n in sorted(mod_counts.items()) if d != "Runes"},
                   "runes": len(runes), "rune_slots": sum(len(r["slots"]) for r in runes.values()),
                   "duplicated_in_source": dict(pd.DUPLICATES)},
        "renamed_bases": raw["renamedBases"] if isinstance(raw["renamedBases"], dict) else {},
    }
    pd.write(pd.CALC / "gamedata" / args.versao / "items.json", head, {"bases": bases, "mods": mods, "runes": runes})
    for where, keys in sorted(unknown.items()):
        print(f"aviso: campos sem nome próprio em {where}: {sorted(keys)}")


if __name__ == "__main__":
    main()
