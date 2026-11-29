"""Gera renderer/data/items.js (o que pode cair em cada faixa de nível) do RePoE PoE 2: mods.json (tiers por nível
exigido) e base_items.json (frascos e charms por nível de drop). Afixos de corrupção e de essência ficam fora.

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


def rng(lo, hi, suf=""):
    return f"{lo}{suf}" if lo == hi else f"{lo}-{hi}{suf}"


def main() -> int:
    offline = "--offline" in sys.argv
    mods = fetch("mods.min.json", offline)
    bases = fetch("base_items.min.json", offline)
    th = []
    for lv, name, lo, hi in tiers(mods, "base_movement_velocity_+%", "boots"):
        th.append({"lv": lv, "cat": "Bota", "t": f"{name}: +{rng(lo, hi, '%')} velocidade"})
    for lv, name, lo, hi in tiers(mods, "base_maximum_life", "body_armour"):
        th.append({"lv": lv, "cat": "Vida", "t": f"{name}: +{rng(lo, hi)} vida"})
    for lv, name, lo, hi in tiers(mods, "base_fire_damage_resistance_%", "ring"):
        th.append({"lv": lv, "cat": "Res", "t": f"+{rng(lo, hi, '%')} res (fogo/gelo/raio)"})
    for lv, name, lo, hi in tiers(mods, "base_resist_all_elements_%", "ring"):
        th.append({"lv": lv, "cat": "Todas res", "t": f"+{rng(lo, hi, '%')} todas res"})
    for lv, name, lo, hi in tiers(mods, "base_chaos_damage_resistance_%", "ring"):
        th.append({"lv": lv, "cat": "Caos", "t": f"+{rng(lo, hi, '%')} res de caos"})
    for lv, name, lo, hi in tiers(mods, "base_spirit_from_equipment", "amulet"):
        th.append({"lv": lv, "cat": "Spirit", "t": f"{name}: +{rng(lo, hi)} spirit (amuleto)"})
    for cls, cat, label in (("LifeFlask", "Vida flask", ""), ("UtilityFlask", "Charm", "")):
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
        "summary": ["Bota", "Vida", "Res", "Spirit", "Vida flask", "Charm"],
        "zoneNotes": {},
        "rules": [
            "ilvl do drop = nível da área. Um afixo só rola se o ilvl for maior ou igual ao nível do tier dele.",
            "Fique abaixo do nível da zona: os drops seguem o ilvl da zona, não o seu nível.",
            "Sem sockets de link no PoE 2: a skill escala por nível de gema (Uncut Skill Gem) e supports. Olhe bota (velocidade), qualquer raro com vida + res e os slots de charm.",
            "Runas e Soul Cores entram nos sockets de arma/armadura martial: resistência e vida baratas na campanha.",
        ],
    }
    body = "window.ITEMS = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n"
    body += "if (window.ITEMS_NOTES) Object.assign(window.ITEMS.zoneNotes, window.ITEMS_NOTES);\n"
    with open(OUT, "w", encoding="utf8", newline="\n") as f:
        f.write(header + body)
    cats = {}
    for t in th:
        cats[t["cat"]] = cats.get(t["cat"], 0) + 1
    print(f"{OUT}: {len(th)} tiers {cats}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
