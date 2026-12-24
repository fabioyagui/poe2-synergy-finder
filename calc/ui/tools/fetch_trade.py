"""Baixa as listas públicas do mercado do PoE 2 (leagues e filtros de stat) para gamedata/trade.json.

Uso: python ui/tools/fetch_trade.py [pasta com leagues.json e stats.json já baixados]
Rode de novo quando uma league começar ou um patch criar modificadores. As mesmas listas que o Path of Building lê;
nenhuma busca é feita aqui: a página só monta o link, e quem abre é o navegador do usuário.
"""
import datetime
import json
import pathlib
import sys
import urllib.request

BASE = "https://www.pathofexile.com/api/trade2/data/"
# Uma letra por grupo de filtro do site.
GROUPS = {"explicit": "e", "implicit": "i", "enchant": "n", "fractured": "f", "desecrated": "d", "crafted": "c", "rune": "r", "skill": "s"}


def load(name, folder):
    if folder:
        return json.loads((pathlib.Path(folder) / f"{name}.json").read_text(encoding="utf-8"))["result"]
    req = urllib.request.Request(BASE + name, headers={"User-Agent": "poe2-calc-ui (public trade lists)"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)["result"]


def main():
    folder = sys.argv[1] if len(sys.argv) > 1 else None
    rows = {}
    for group in load("stats", folder):
        letter = GROUPS.get(group["id"])
        if not letter:
            continue
        for e in group["entries"]:
            key = (e["text"], e["id"].split(".", 1)[1])
            rows[key] = rows.get(key, "") + letter
    leagues = [x["id"] for x in load("leagues", folder) if x.get("realm") == "poe2"]
    if not rows or not leagues:
        sys.exit("lista vazia: nada gravado")
    out = pathlib.Path(__file__).resolve().parents[2] / "gamedata" / "trade.json"
    lines = ",\n".join(json.dumps([t, i, g], ensure_ascii=False, separators=(",", ":")) for (t, i), g in sorted(rows.items()))
    head = {"source": "pathofexile.com/api/trade2/data", "fetched": datetime.date.today().isoformat(), "leagues": leagues,
            "groups": {v: k for k, v in GROUPS.items()}}
    out.write_text(json.dumps(head, ensure_ascii=False)[:-1] + ',\n"stats": [\n' + lines + "\n]}\n", encoding="utf-8", newline="\n")
    print(f"{out.name}: {len(rows)} filtros, leagues: {', '.join(leagues)}")


if __name__ == "__main__":
    main()
