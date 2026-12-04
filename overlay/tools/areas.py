"""Gera renderer/data/areas.js a partir do world_areas.json do RePoE (PoE 2).

O Client.txt do PoE 2 só diz o id da área ("Generating level 17 area \"G2_10_1\""), sem o nome: esta tabela
dá nome, nível, ato, waypoint, cidade, ligações e chefes de cada área da campanha. Rode de novo quando o RePoE
atualizar (1.0: Atos 5 e 6) e os ids novos entram sem mexer no código.

Uso (na raiz do overlay):  python -I tools/areas.py [--offline]
Baixa https://repoe-fork.github.io/poe2/world_areas.min.json para tools/cache/ (--offline usa o cache).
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
OUT = os.path.join(ROOT, "renderer", "data", "areas.js")
URL = "https://repoe-fork.github.io/poe2/world_areas.min.json"

# Ids da campanha: G<ato>_... (Atos 1-6), P<n>_... (Interlúdios), cidade do fim de jogo. Fora: mapas do mundo
# ("G1_WorldMap"), áreas [DNT] (do not translate = não usadas) e o navio do Ato 4.
KEEP = re.compile(r"^(G\d+_|P\d+_|G_Endgame_Town$)")
DROP = re.compile(r"WorldMap$|^G4_ship$")


def fetch(offline: bool) -> dict:
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, "world_areas.min.json")
    if not offline:
        with urllib.request.urlopen(URL, timeout=60) as r, open(path, "wb") as f:
            f.write(r.read())
    with open(path, encoding="utf8") as f:
        return json.load(f)


def short_boss(meta: str) -> str:
    name = meta.rsplit("/", 1)[-1]
    return re.sub(r"_+$", "", name)


def build(raw: dict) -> dict:
    keep = {k: v for k, v in raw.items() if KEEP.match(k) and not DROP.search(k) and "[DNT" not in v.get("name", "")}
    out = {}
    for k, v in keep.items():
        conns = []
        for c in v.get("connections", []):
            if c in keep and c != k and c not in conns:
                conns.append(c)
        out[k] = {
            "n": v["name"],
            "lv": v.get("area_level", 0),
            "act": v.get("act", 0),
            "wp": bool(v.get("has_waypoint")),
            "town": bool(v.get("is_town")),
            "c": conns,
            "boss": [short_boss(b) for b in v.get("bosses", [])],
        }
    # ligações são de mão dupla no jogo; o dado às vezes só lista um lado
    for k, v in out.items():
        for c in v["c"]:
            if k not in out[c]["c"]:
                out[c]["c"].append(k)
    return out


def main() -> int:
    offline = "--offline" in sys.argv
    raw = fetch(offline)
    areas = build(raw)
    acts = sorted({v["act"] for v in areas.values()})
    header = (
        f"/* Gerado por tools/areas.py em {date.today().isoformat()} do world_areas.json do RePoE PoE 2 ({URL}).\n"
        " * n = nome, lv = nível da área, act = ato nos dados (Interlúdios = 6), wp = waypoint, town = cidade,\n"
        " * c = ligações (ids), boss = chefes (nome curto do Metadata). Não edite à mão: rode o script de novo. */\n"
    )
    body = "window.AREAS = " + json.dumps(areas, ensure_ascii=False, separators=(",", ":")) + ";\n"
    meta = json.dumps({"gerado": date.today().isoformat(), "fonte": URL, "areas": len(areas), "atos": acts}, ensure_ascii=False)
    with open(OUT, "w", encoding="utf8", newline="\n") as f:
        f.write(header + body + "window.AREAS_META = " + meta + ";\n")
    print(f"{OUT}: {len(areas)} áreas, atos {acts}")
    for a in acts:
        ids = [k for k, v in areas.items() if v["act"] == a]
        towns = [areas[k]["n"] for k in ids if areas[k]["town"]]
        print(f"  ato {a}: {len(ids)} áreas, cidades: {', '.join(towns) or '-'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
