"""Gera crates/calc-items/tests/fixtures.json: para cada item de `test_items.py`, o que o `Classes/Item.lua` do PoB
instalado monta (base, qualidade, weaponData, armourData, Spirit e os mods que sobram depois dos locais).
`cargo test -p calc-items` compara o motor com isso.

O item é criado como o PoB cria ao abrir uma build (`new("Item", texto)`), sem o `NormaliseQuality` a mais do
"colar item": a qualidade é a do texto. Uso: python calc/tools/items/make_fixtures.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(CALC / "tools" / "statmap"))
from build_statmap import Converter, NoFit, engine_config  # noqa: E402
import build_itemmap  # noqa: E402
from build_itemmap import prepare  # noqa: E402
import pob_oracle  # noqa: E402
import test_items  # noqa: E402

TYPES = ("Physical", "Lightning", "Cold", "Fire", "Chaos")


def slot_num(slot: str, base_type: str, weapon: bool) -> int | None:
    if weapon or base_type in ("Wand", "Sceptre", "Staff", "Ring"):
        return int(next(c for c in slot if c.isdigit()))
    return None


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    pob = Path(engine_config()["pob_src_path"])
    conv = Converter((pob / "Data" / "Global.lua").read_text(encoding="utf-8"))
    items = test_items.all_items()
    names = list(items)
    first = pob_oracle.ask(items=[{"text": items[n][1]} for n in names])["items"]
    requests = []
    for n, f in zip(names, first):
        if "error" in f:
            raise SystemExit(f"{n}: {f['error']}")
        num = slot_num(items[n][0], f["type"], bool(f.get("weaponData")))
        requests.append({"text": items[n][1], "slotNum": num, "bonded": False})
        requests.append({"text": items[n][1], "slotNum": num, "bonded": True})
    answers = pob_oracle.ask(items=requests)["items"]
    # Linha que o PoB lê mas o motor não representa inteira (um dos mods é LIST, MAX...): o motor deixa a linha toda
    # de fora e avisa. `partial` guarda os mods representáveis dessas linhas, para o teste descontá-los.
    texts = sorted({l["line"].removeprefix("Bonded: ") for a in answers for l in a["lines"]})
    read = pob_oracle.ask(lines=texts)["lines"]

    def to_entry(mod):
        # GemProperty e ExtraAura de aliados são LIST no PoB com tradução própria no itemmap (build_itemmap.py).
        special = build_itemmap.gem_property(mod) or build_itemmap.ally_aura(conv, mod)
        if special is not None:
            return special
        prepared, _ = prepare(mod)
        return conv.convert(prepared)

    def fit(mod):
        e = to_entry(mod)
        return {"stat": e["stat"], "kind": e["kind"], "value": e["value"], "when": e.get("when", []), "per": e.get("per"),
                "target": e.get("target", "own")}

    partial_of = {}
    for line, r in read.items():
        good, bad = [], 0
        for mod in (r.get("mods") or []) if not r.get("extra") else []:
            try:
                good.append(fit(mod))
            except (NoFit, KeyError, TypeError, AttributeError):
                bad += 1
        if bad and good:
            partial_of[line] = good
    out = []
    for i, n in enumerate(names):
        for bonded in (False, True):
            a = answers[2 * i + int(bonded)]
            mods, unfit = [], []
            for mod in a["mods"]:
                if mod["name"].startswith("Multiplier:QualityOn"):
                    continue  # o motor grava a qualidade como contador (saída), não como modificador
                try:
                    e = to_entry(mod)
                    mods.append({"stat": e["stat"], "kind": e["kind"], "value": e["value"], "when": e.get("when", []), "per": e.get("per"),
                                 "target": e.get("target", "own")})
                except (NoFit, KeyError, TypeError, AttributeError) as err:
                    unfit.append(f"{mod.get('name')}: {err}")
            w = a.get("weaponData") or None
            arm = a.get("armourData") or None
            rec = {"name": n + ("+bonded" if bonded else ""), "slot": items[n][0], "slot_num": requests[2 * i]["slotNum"], "bonded": bonded,
                   "text": items[n][1], "base_id": a["baseId"], "type": a["type"], "rarity": a["rarity"], "quality": a.get("quality") or 0,
                   "corrupted": a["corrupted"], "spirit": a.get("spiritValue"), "mods": mods, "unfit": unfit,
                   "lines_not_read": [l["line"] for l in a["lines"] if l["extra"] and (bonded or not l["bonded"])],
                   "partial": [{"line": l["line"].removeprefix("Bonded: "), "mods": partial_of[l["line"].removeprefix("Bonded: ")]}
                               for l in a["lines"] if l["line"].removeprefix("Bonded: ") in partial_of and (bonded or not l["bonded"])]}
            if w:
                rec["weapon"] = {"damage": [[w[t + "Min"], w[t + "Max"]] if w.get(t + "Min") else None for t in TYPES],
                                 "crit_chance": w["CritChance"], "attack_rate": w["AttackRate"], "range": w["range"],
                                 "reload_time": w.get("ReloadTime")}
            if arm:
                rec["armour"] = {"armour": arm.get("Armour", 0), "evasion": arm.get("Evasion", 0), "energy_shield": arm.get("EnergyShield", 0),
                                 "ward": arm.get("Ward", 0), "block_chance": arm.get("BlockChance")}
            out.append(rec)
    path = CALC / "crates" / "calc-items" / "tests" / "fixtures.json"
    path.write_text(json.dumps({"source": f"PoB {pob.parent.name}, Classes/Item.lua via tools/items/pob_oracle.lua", "items": out},
                               ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{path.relative_to(CALC)}: {len(out)} itens")
    for rec in out:
        if not rec["bonded"]:
            print(f"  {rec['name']}: {rec['base_id'].split('/')[-1]} q{rec['quality']} mods={len(rec['mods'])} unfit={len(rec['unfit'])} "
                  f"não lidas={rec['lines_not_read']}")


if __name__ == "__main__":
    main()
