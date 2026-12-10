"""Gera renderer/data/items.js (o que pode cair em cada faixa de nível) do RePoE PoE 2: mods.json (tiers por nível
exigido, incluindo +nível de skills e dano de arma) e base_items.json (frascos e charms por nível de drop). Afixos de corrupção e de essência ficam fora.

Uso (na raiz do overlay):  python -I tools/items.py [--offline]
"""
import json
import os
import re
import sys
import urllib.request
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CACHE = os.path.join(HERE, "cache")
OUT = os.path.join(ROOT, "renderer", "data", "items.js")
BASE = "https://repoe-fork.github.io/poe2/"


def fetch(name: str, offline: bool) -> object:
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if not offline or not os.path.exists(path):
        with urllib.request.urlopen(BASE + name, timeout=120) as r, open(path, "wb") as f:
            f.write(r.read())
    with open(path, encoding="utf8") as f:
        return json.load(f)


def tiers(mods: dict, stat_id: str, tag: str) -> list:
    """(nível exigido, nome do afixo, min, max) dos afixos de item com um só stat, que nascem na tag dada."""
    rows = set()
    for k, v in mods.items():
        if v.get("domain") != "item" or v.get("is_essence_only") or k.startswith("Corruption"):
            continue
        if len(v["stats"]) != 1 or v["stats"][0]["id"] != stat_id or not v.get("name"):
            continue
        if not any(w["tag"] == tag and w["weight"] > 0 for w in v.get("spawn_weights", [])):
            continue
        s = v["stats"][0]
        rows.add((v["required_level"], v["name"], s["min"], s["max"]))
    return sorted(rows)


SLOT = {"amulet": "amulet", "gloves": "gloves", "helmet": "helmet", "focus": "focus", "quiver": "quiver", "wand": "wand",
        "staff": "staff", "sceptre": "sceptre", "bow": "bow", "spear": "spear", "crossbow": "crossbow",
        "one_hand_weapon": "1H weapon", "two_hand_weapon": "2H weapon"}
KINDS = (("melee", "Melee"), ("minion", "Minion"), ("projectile", "Projectile"), ("spell", "Spell"))
WEAPONS = ("wand", "staff", "sceptre", "bow", "spear", "crossbow", "one_hand_weapon", "two_hand_weapon")


def gem_levels(mods: dict) -> dict:
    """{tipo: [(nível exigido, +N, [tags])]} dos afixos "+N to Level of all <tipo> Skills" que nascem em algum item."""
    out = {}
    for kind, _ in KINDS:
        rows = set()
        for k, v in mods.items():
            if v.get("domain") != "item" or v.get("is_essence_only") or k.startswith("Corruption") or not v.get("name"):
                continue
            if len(v["stats"]) != 1 or v["stats"][0]["id"] != kind + "_skill_gem_level_+":
                continue
            tags = tuple(sorted(w["tag"] for w in v.get("spawn_weights", []) if w["weight"] > 0 and w["tag"] in SLOT))
            if tags:
                rows.add((v["required_level"], v["stats"][0]["min"], tags))
        out[kind] = sorted(rows)
    return out


def skill_tiers(mods: dict) -> list:
    """Limiares de +skills: um por +N nas peças (amuleto, elmo, luva, foco, aljava) e um por nível nas armas."""
    gl = gem_levels(mods)
    th = []
    by_n = {}     # +N -> [(nível, tipo, peças)]
    by_lv = {}    # nível -> ["arma +N tipo"]
    for kind, label in KINDS:
        for lv, n, tags in gl[kind]:
            gear = [SLOT[t] for t in tags if t not in WEAPONS]
            if gear:
                by_n.setdefault(n, []).append((lv, label, gear))
            for t in tags:
                if t in WEAPONS:
                    by_lv.setdefault(lv, []).append(f"{SLOT[t]} +{n} {label}")
    for n, rows in sorted(by_n.items()):
        first = min(r[0] for r in rows)
        parts = [f"{label} ({', '.join(gear)}{'' if lv == first else f'; level {lv}'})" for lv, label, gear in rows]
        th.append({"lv": first, "cat": "+Skills", "t": f"+{n}: " + ", ".join(parts)})
    for lv, parts in sorted(by_lv.items()):
        th.append({"lv": lv, "cat": "Weapon +skills", "t": ", ".join(sorted(parts))})
    return th


def rng(lo, hi, suf=""):
    return f"{lo}{suf}" if lo == hi else f"{lo}-{hi}{suf}"


# Classes de item que a campanha troca: armas (marciais e de caster), mão secundária e as quatro peças de armadura.
# `kind` diz para que build a classe serve; o painel cruza com o gear do guia ou da etapa do Finder (gearplan.js).
BASE_CLASSES = {
    "One Hand Mace": ("1H Mace", "martial"), "Two Hand Mace": ("2H Mace", "martial"), "One Hand Sword": ("1H Sword", "martial"),
    "Two Hand Sword": ("2H Sword", "martial"), "One Hand Axe": ("1H Axe", "martial"), "Two Hand Axe": ("2H Axe", "martial"),
    "Spear": ("Spear", "martial"), "Flail": ("Flail", "martial"), "Dagger": ("Dagger", "martial"), "Claw": ("Claw", "martial"),
    "Warstaff": ("Warstaff", "martial"), "Bow": ("Bow", "martial"), "Crossbow": ("Crossbow", "martial"),
    "Wand": ("Wand", "caster"), "Sceptre": ("Sceptre", "caster"), "Staff": ("Staff", "caster"), "Focus": ("Focus", "caster"),
    "Quiver": ("Quiver", "martial"), "Shield": ("Shield", "any"), "Buckler": ("Buckler", "any"),
    "Body Armour": ("Body Armour", "any"), "Helmet": ("Helmet", "any"), "Gloves": ("Gloves", "any"), "Boots": ("Boots", "any"),
}
DEF_TAGS = ("str_armour", "dex_armour", "int_armour", "str_dex_armour", "str_int_armour", "dex_int_armour", "str_dex_int_armour")


def skill_name(mid: str) -> str:
    """'Metadata/Items/Gems/SkillGemDiscipline' -> 'Discipline' (o texto que o jogo mostra fica no RePoE de gems; aqui basta o nome)."""
    tail = re.sub(r"^(?:SkillGem|Gem)", "", mid.rsplit("/", 1)[-1])
    tail = re.sub(r"(?:Player|WeaponSkill)$", "", tail)
    return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", tail)


def bases_by_class(bases: dict) -> dict:
    """{classe: [{n, lv, req, dmg?, aps?, crit?, ar?, ev?, es?, def?, grant?}]} das bases lançadas, por nível de drop.
    dmg = média do físico da base; aps = ataques por segundo; def = atributo da armadura (str, dex, int, str_dex...)."""
    out = {}
    for v in bases.values():
        cls = v.get("item_class")
        if cls not in BASE_CLASSES or v.get("release_state") != "released" or v.get("domain") != "item":
            continue
        pr = v.get("properties") or {}
        req = v.get("requirements") or {}
        row = {"n": v["name"], "lv": int(v.get("drop_level") or 1),
               "req": {k[0]: int(req.get(k) or 0) for k in ("strength", "dexterity", "intelligence") if req.get(k)}}
        if "physical_damage_min" in pr:
            row["dmg"] = round((pr["physical_damage_min"] + pr["physical_damage_max"]) / 2, 1)
        if pr.get("attack_time"):
            row["aps"] = round(1000 / pr["attack_time"], 2)
        if pr.get("critical_strike_chance"):
            row["crit"] = round(pr["critical_strike_chance"] / 100, 1)
        for key, short in (("armour", "ar"), ("evasion", "ev"), ("energy_shield", "es")):
            if isinstance(pr.get(key), dict) and pr[key].get("max"):
                row[short] = int(pr[key]["max"])
        tags = v.get("tags") or []
        d = [t for t in DEF_TAGS if t in tags]
        if d:
            row["def"] = d[0].replace("_armour", "")
        if v.get("skills_granted"):
            row["grant"] = ", ".join(skill_name(x) for x in v["skills_granted"])
        # Bases Runeforged/Runemastered vieram com a liga Runes of Aldur (0.5): fora da lista da campanha [VERIFY na 1.0].
        if row["lv"] > 90 or re.match(r"^Rune(forged|mastered) ", v["name"]):
            continue
        rows = out.setdefault(cls, [])
        if any(r["n"] == row["n"] for r in rows):
            continue
        rows.append(row)
    for cls, rows in out.items():
        rows.sort(key=lambda r: (r["lv"], r["n"]))
    return out


FLASK_KIND = {"LifeFlask": "life", "ManaFlask": "mana", "UtilityFlask": "charm"}


def flask_data(mods: dict, bases: dict) -> dict:
    """Frascos de vida e mana por tier (nível de drop, recuperação por uso, duração, cargas), charms (nível de drop,
    duração, cargas por uso) e os afixos de frasco/charm por família: tiers (nível, nome, min, max) e em que
    tipo nascem (`life`, `mana`, `charm`). Famílias sem peso de spawn (as imunidades de frasco do PoE 1) ficam fora."""
    out = {"life": [], "mana": [], "charm": [], "mods": {}}
    seen = set()
    for v in bases.values():
        kind = FLASK_KIND.get(v.get("item_class"))
        if not kind or v.get("release_state") != "released" or (v["drop_level"], v["name"]) in seen:
            continue
        seen.add((v["drop_level"], v["name"]))
        pr = v.get("properties") or {}
        row = {"n": v["name"], "lv": v["drop_level"], "dur": pr.get("duration"), "ch": pr.get("charges_max"), "use": pr.get("charges_per_use")}
        if kind == "life":
            row["rec"] = pr.get("life_per_use")
        elif kind == "mana":
            row["rec"] = pr.get("mana_per_use")
        out[kind].append(row)
    for kind in ("life", "mana", "charm"):
        out[kind].sort(key=lambda r: r["lv"])
    fam = {}
    for k, v in mods.items():
        if v.get("domain") != "flask" or v.get("generation_type") not in ("prefix", "suffix") or not v.get("name"):
            continue
        tags = {w["tag"] for w in v.get("spawn_weights", []) if w["weight"] > 0}
        if not tags:
            continue
        on = ["life", "mana", "charm"] if "default" in tags else [x for x, t in (("life", "life_flask"), ("mana", "mana_flask"), ("charm", "utility_flask")) if t in tags]
        f = fam.setdefault(v["type"], {"gen": v["generation_type"], "stat": v["stats"][0]["id"], "on": on, "tiers": set()})
        s = v["stats"][0]
        f["tiers"].add((v["required_level"], v["name"], s["min"], s["max"]))
    for t, f in fam.items():
        f["tiers"] = [{"lv": lv, "n": n, "lo": lo, "hi": hi} for lv, n, lo, hi in sorted(f["tiers"])]
        out["mods"][t] = f
    return out


def main() -> int:
    offline = "--offline" in sys.argv
    mods = fetch("mods.min.json", offline)
    bases = fetch("base_items.min.json", offline)
    th = []
    for lv, name, lo, hi in tiers(mods, "base_movement_velocity_+%", "boots"):
        th.append({"lv": lv, "cat": "Boots", "t": f"{name}: {rng(lo, hi, '%')} increased Movement Speed"})
    for lv, name, lo, hi in tiers(mods, "base_maximum_life", "body_armour"):
        th.append({"lv": lv, "cat": "Life", "t": f"{name}: +{rng(lo, hi)} to maximum Life"})
    for lv, name, lo, hi in tiers(mods, "base_fire_damage_resistance_%", "ring"):
        th.append({"lv": lv, "cat": "Res", "t": f"+{rng(lo, hi, '%')} to Fire/Cold/Lightning Resistance"})
    for lv, name, lo, hi in tiers(mods, "base_resist_all_elements_%", "ring"):
        th.append({"lv": lv, "cat": "All res", "t": f"+{rng(lo, hi, '%')} to all Elemental Resistances"})
    for lv, name, lo, hi in tiers(mods, "base_chaos_damage_resistance_%", "ring"):
        th.append({"lv": lv, "cat": "Chaos", "t": f"+{rng(lo, hi, '%')} to Chaos Resistance"})
    for lv, name, lo, hi in tiers(mods, "base_spirit_from_equipment", "amulet"):
        th.append({"lv": lv, "cat": "Spirit", "t": f"{name}: +{rng(lo, hi)} to Spirit (amulet)"})
    th += skill_tiers(mods)
    for lv, name, lo, hi in tiers(mods, "local_physical_damage_+%", "weapon"):
        th.append({"lv": lv, "cat": "Weapon", "t": f"{name}: {rng(lo, hi, '%')} increased Physical Damage"})
    for lv, name, lo, hi in tiers(mods, "attack_speed_+%", "gloves"):
        th.append({"lv": lv, "cat": "Gloves", "t": f"{rng(lo, hi, '%')} increased Attack Speed"})
    for lv, name, lo, hi in tiers(mods, "critical_strike_chance_+%", "helmet"):
        th.append({"lv": lv, "cat": "Crit", "t": f"{rng(lo, hi, '%')} increased Critical Hit Chance (helmet, amulet)"})
    for cls, cat, label in (("LifeFlask", "Life flask", ""), ("UtilityFlask", "Charm", "")):
        seen = set()
        for v in bases.values():
            if v.get("item_class") != cls or v.get("release_state") != "released":
                continue
            key = (v["drop_level"], v["name"])
            if key in seen:
                continue
            seen.add(key)
        for lv, name in sorted(seen):
            th.append({"lv": lv, "cat": cat, "t": name})
    th.sort(key=lambda t: (t["cat"], t["lv"]))
    header = (
        f"/* Gerado por tools/items.py em {date.today().isoformat()} do RePoE PoE 2 (mods + base_items).\n"
        " * thresholds: a partir de que nível de área cada tier pode rolar (afixo) ou cair (base). Afixos de corrupção e\n"
        " * essência ficam fora. Regra do PoE 2: ilvl do drop = nível da área; o afixo só rola se ilvl >= nível do tier.\n"
        " * summary: categorias do cartão 'melhor possível aqui'. zoneNotes: notas por id de área (editar à mão em\n"
        " * renderer/data/items-notes.js, que este arquivo lê se existir). */\n"
    )
    data = {
        "thresholds": th,
        "bases": bases_by_class(bases),
        "baseClasses": {k: {"label": a, "kind": b} for k, (a, b) in BASE_CLASSES.items()},
        "flasks": flask_data(mods, bases),
        "summary": ["Boots", "Life", "Res", "+Skills", "Weapon", "Spirit", "Life flask", "Charm"],
        # regra de craft de campanha (Mirror Tier, "How Top Players Get Fully Geared On League Start", lido em 2026-12-02)
        "craft": "Transmutation and Augmentation on every piece you will wear; Regal only with two good mods.",
        "zoneNotes": {},
        "rules": [
            "Drop ilvl = area level. An affix only rolls if the ilvl is at least the tier's level.",
            "Stay below the zone level: drops follow the zone ilvl, not your level.",
            "No link sockets in PoE 2: the skill scales by gem level (Uncut Skill Gem) and supports. Look at boots (speed), any rare with life + res and the charm slots.",
            "Runes and Soul Cores go into martial weapon/armour sockets: cheap resistance and life in the campaign.",
        ],
    }
    body = "window.ITEMS = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n"
    body += "if (window.ITEMS_NOTES) Object.assign(window.ITEMS.zoneNotes, window.ITEMS_NOTES);\n"
    with open(OUT, "w", encoding="utf8", newline="\n") as f:
        f.write(header + body)
    cats = {}
    for t in th:
        cats[t["cat"]] = cats.get(t["cat"], 0) + 1
    print(f"{OUT}: {len(th)} tiers {cats}; bases: " + ", ".join(f"{k} {len(v)}" for k, v in sorted(data["bases"].items())))
    return 0


if __name__ == "__main__":
    sys.exit(main())
