"""Gera enemies.json e effects.json do módulo Dummy.

Uso (na raiz do Finder): python calc/ui/modules/dummy/build_data.py <pasta de trabalho>

- enemies.json: lido do cliente do jogo instalado (`mods`, `monstervarieties`, `worldareas`). A Life de um monstro é
  Life da tabela do nível × LifeMultiplier da variedade × a da raridade (`monster_life_+%_final_from_rarity`).
  Conferência a cada rodada: o LifeMultiplier tem de ser o de `Data/Spectres.lua` do PoB em todos os monstros comuns.
- effects.json: o que cada gem faz no alvo, por stat de gamedata/skills.json. As durações sem stat são as do texto do jogo.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from statistics import median

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[2]
sys.path.insert(0, str(CALC.parent))
from src import pob_layer  # noqa: E402
from src.farm import datc64, gamedata  # noqa: E402

TABLES = ("mods", "monstervarieties", "worldareas", "stats")
SKIP = re.compile(r"DNT|UNUSED|Programming", re.I)

# Stat da gem -> estado do alvo. `ms`: o valor do stat é a duração; `chance`: é a chance em %.
RULES = [
    (r"^(final_strike_)?apply_X_armour_break_on_hit$", "armour", None),
    (r"^armour_break_physical_damage_%_dealt_as_armour_break$", "armour", "percent:Physical"),
    (r"^armour_break_fire_damage_%_dealt_as_armour_break$", "armour", "percent:Fire"),
    (r"^chaos_damage_%_dealt_as_armour_break$", "armour", "percent:Chaos"),
    # Support que aumenta a quebra: não quebra sozinho.
    (r"^support_increased_armour_break_armour_break_amount_\+%_final$", "armour-more", "more"),
    (r"^sunder_armor_break_extra_magnitude$", "sundered", None),
    (r"^warcry_intimidate_for_ms$", "intimidated", "ms"),
    (r"^global_maim_on_hit$", "maimed", None),
    (r"^maim_on_hit_%$", "maimed", "chance"),
    (r"^(attacks_|global_)?chance_to_blind_on_hit_%$", "blinded", "chance"),
    (r"^base_chance_to_daze_%$", "dazed", "chance"),
    (r"^chance_to_crush_on_hit_%$", "crushed", "chance"),
]


def enemies(work: Path) -> dict:
    gamedata.extract([f"data/balance/{t}.datc64" for t in TABLES], work)
    spec = gamedata._spec()
    mods, varieties, areas, stats = (datc64.read(work / f"data/balance/{t}.datc64", t, spec).rows() for t in TABLES)
    spectres = (pob_layer.pob_root() / "src/Data/Spectres.lua").read_text(encoding="utf-8")
    by_id = {v["Id"]: v for v in varieties}
    checked = 0
    for m in re.finditer(r'minions\["(.*?)"\] = \{.*?\n\tlife = ([\d.]+),', spectres, re.S):
        if m[1] in by_id:
            if abs(by_id[m[1]]["LifeMultiplier"] / 100 - float(m[2])) > 0.011:
                raise SystemExit(f"LifeMultiplier diferente do PoB em {m[1]}: a tabela do cliente mudou de forma")
            checked += 1
    if checked < 500:
        raise SystemExit(f"só {checked} monstros conferidos com o PoB")

    def stat_of(mod_id: str, stat: str) -> int:
        mod = next(m for m in mods if m["Id"] == mod_id)
        for k in range(1, 5):
            if mod[f"Stat{k}"] is not None and stats[mod[f"Stat{k}"]]["Id"] == stat:
                return mod[f"Stat{k}Value"][0]
        raise SystemExit(f"{mod_id} sem {stat}")

    rarity = {name: {"life": stat_of(life, "monster_life_+%_final_from_rarity"), "damage": stat_of(damage, "monster_rarity_damage_+%_final")}
              for name, life, damage in (("Magic", "MonsterMagic2", "MonsterMagic5"), ("Rare", "MonsterRare2", "MonsterRare5"),
                                         ("Unique", "MonsterUnique2", "MonsterUnique5"))}

    def bosses(rows: list[dict], levels: bool) -> list[dict]:
        out = {}
        for a in rows:
            for i in a["Bosses"]:
                v = varieties[i] if i is not None and i < len(varieties) else None
                if v and v["Name"] and not SKIP.search(v["Name"]):
                    row = {"name": v["Name"], "area": a["Name"], "life": v["LifeMultiplier"], "damage": v["DamageMultiplier"]}
                    if levels:
                        row["level"] = a["AreaLevel"]
                    out.setdefault((v["Name"], v["LifeMultiplier"]), row)
        return sorted(out.values(), key=lambda b: (b.get("level", 0), b["name"]))

    # O início de cada ato; as áreas de nível maior que o do ato seguinte são versões de endgame.
    starts = [1, 16, 33, 46, 54, 61, 65]
    acts = []
    for act in range(1, 7):
        lo, hi = starts[act - 1], starts[act] - 1
        rows = [a for a in areas if a["Act"] == act and lo <= a["AreaLevel"] <= hi and not a["IsTown"] and not SKIP.search(a["Name"] or "DNT")]
        acts.append({"act": act, "min": min(a["AreaLevel"] for a in rows), "max": max(a["AreaLevel"] for a in rows), "bosses": bosses(rows, True)})
    maps = bosses([a for a in areas if a["IsMapArea"] and not SKIP.search(a["Name"] or "DNT")], False)
    end = bosses([a for a in areas if a["Act"] == 10 and not a["IsMapArea"] and not SKIP.search(a["Name"] or "DNT")], True)
    return {"client": gamedata.game_version(), "checked": checked, "rarity": rarity, "acts": acts,
            "maps": {"typical": median(b["life"] for b in maps), "bosses": sorted(maps, key=lambda b: b["name"])}, "endgame": end}


def effects() -> dict:
    skills = json.loads((CALC / "gamedata/1.0/skills.json").read_text(encoding="utf-8"))["skills"]
    out: dict[str, list] = {}
    for key, skill in skills.items():
        if "Player" not in key:
            continue
        for part in skill["stat_sets"]:
            const = {c["id"]: c["value"] for c in part["constant_stats"]}
            top = next((l for l in part["levels"] if l.get("level") == 20), part["levels"][0] if part["levels"] else {})
            values = {**dict(zip(part["stats"], top.get("values") or [])), **const}
            for stat in [*part["stats"], *const]:
                for rule, state, what in RULES:
                    if re.match(rule, stat):
                        row = {"state": state}
                        if what and values.get(stat):
                            name, _, kind = what.partition(":")
                            row[name] = values[stat]
                            if kind:
                                row["type"] = kind
                        if row not in out.setdefault(skill["name"], []):
                            out[skill["name"]].append(row)
    return dict(sorted(out.items()))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    for name, data in (("enemies", enemies(Path(sys.argv[1]))), ("effects", effects())):
        (HERE / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    e = json.loads((HERE / "enemies.json").read_text(encoding="utf-8"))
    print(e["checked"], e["rarity"], [(a["act"], a["min"], a["max"], len(a["bosses"])) for a in e["acts"]], len(e["maps"]["bosses"]), e["maps"]["typical"])
    for b in e["endgame"]:
        print("  ", b)
    print((HERE / "effects.json").read_text(encoding="utf-8")[:1800])
