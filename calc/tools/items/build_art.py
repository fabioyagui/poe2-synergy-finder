"""Arte e tamanho de cada base, runa e unique, pelo nome. Uso: python build_art.py [pasta com base_items.json e uniques.json]

Lê `base_items` e `uniques` do RePoE (fork do PoE 2; baixa quando a pasta não é dada) e grava `item_art.json` ao lado
deste script: nome -> [caminho do .dds sem "Art/" e sem ".dds", largura, altura]. A imagem não é guardada aqui: a página
pede o .dds convertido a image.ggpk.exposed, como o Finder já faz.
"""
import json
import pathlib
import sys
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
URL = "https://repoe-fork.github.io/poe2/{}.min.json"


def load(name, folder):
    if folder:
        return json.loads((folder / f"{name}.json").read_text(encoding="utf-8"))
    request = urllib.request.Request(URL.format(name), headers={"User-Agent": "poe2-tools"})
    with urllib.request.urlopen(request, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def art(row):
    dds = ((row.get("visual_identity") or {}).get("dds_file") or "").replace("\\", "/")
    if not (dds.startswith("Art/") and dds.lower().endswith(".dds")):
        return None
    return [dds[4:-4], int(row.get("inventory_width") or 1), int(row.get("inventory_height") or 1)]


def main():
    folder = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
    items = json.loads((HERE / "../../gamedata/1.0/items.json").resolve().read_text(encoding="utf-8"))
    raw = load("base_items", folder)
    by_id = {b["name"]: raw[i] for i, b in reversed(list(items["bases"].items())) if i in raw and art(raw[i])}
    by_name = {}
    for row in raw.values():
        if row.get("name") and art(row) and (row["name"] not in by_name or row.get("release_state") == "released"):
            by_name[row["name"]] = row
    pick = lambda names: {n: art(by_id.get(n) or by_name[n]) for n in sorted(names) if n in by_id or n in by_name}
    uniques = {}
    for row in load("uniques", folder).values():
        if row.get("name") and art(row) and (row["name"] not in uniques or not row.get("is_alternate_art")):
            uniques[row["name"]] = art(row)
    names = {b["name"] for b in items["bases"].values()}
    out = {"source": "RePoE (repoe-fork, PoE 2): base_items, uniques", "bases": pick(names), "runes": pick(items["runes"]),
           "uniques": dict(sorted(uniques.items()))}
    (HERE / "item_art.json").write_text(json.dumps(out, ensure_ascii=False, indent=0) + "\n", encoding="utf-8", newline="\n")
    print({k: len(v) for k, v in out.items() if isinstance(v, dict)},
          "sem arte:", sorted(names - set(out["bases"])) + sorted(set(items["runes"]) - set(out["runes"])))


if __name__ == "__main__":
    main()
