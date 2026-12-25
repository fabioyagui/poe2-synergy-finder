"""Ícones das moedas da faixa de câmbio: lê o cliente do PoE 2 instalado e grava em modules/exchange/art/ (fora do git).

Uso, na raiz do projeto: python calc/ui/modules/exchange/build_icons.py
Precisa de modules/farm/data/prices.json. Sem os ícones, a faixa mostra os nomes. As imagens são da Grinding Gear Games.
"""
import json
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path.insert(0, str(ROOT))
from src.farm import gamedata  # noqa: E402  (só leitura: extrator do cliente que o Finder já usa)


def main() -> int:
    coins = json.loads((HERE.parent / "farm/data/prices.json").read_text(encoding="utf-8"))["coins"]["items"]
    wanted = {c["name"] for c in coins} | {"Divine Orb", "Chaos Orb", "Exalted Orb"}
    paths = {}
    for item in json.loads((ROOT / "data/assets/base_items.min.json").read_text(encoding="utf-8")).values():
        dds = (item.get("visual_identity") or {}).get("dds_file")
        if item.get("name") in wanted and dds:
            paths.setdefault(item["name"], dds)
    made = gamedata.build_art(sorted(set(paths.values())))
    out = HERE / "art"
    out.mkdir(exist_ok=True)
    index = {}
    for name, dds in sorted(paths.items()):
        if dds not in made:
            continue
        im = Image.open(gamedata.art_file(made[dds])).convert("RGBA")
        im.thumbnail((64, 64), Image.LANCZOS)
        im.save(out / f"{made[dds]}.webp", quality=90)
        index[name] = f"{made[dds]}.webp"
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    print(f"{len(index)} de {len(wanted)} ícones; faltam: {', '.join(sorted(wanted - set(index))) or 'nenhum'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
