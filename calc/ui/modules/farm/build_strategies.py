"""Dados da parte Estratégias da aba Farm. Uso: python calc/ui/modules/farm/build_strategies.py

Sem rede. Grava três coisas, todas fora do git:

- data/mechanics.json: o catálogo de `src/farm/mecanicas.py` com os mestres do atlas e as passivas deles;
- private/strategies.json: as estratégias do autor (`private/farm/estrategias.json`), só para a cópia local ou privada;
- art/: os ícones das mecânicas, dos mestres e das passivas em webp, com `index.json` (chave -> arquivo).

O atlas vem do cache (`data/cache/farm/game/atlas.json`); o cliente do jogo só é lido quando o cache não existe.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path.insert(0, str(ROOT))

from src.farm import gamedata, mecanicas  # noqa: E402

STATES = {"ideia": "ideia", "pendente de teste": "pendente", "medida": "medida", "descartada": "descartada",
          "invalidada": "invalidada"}
# Nome de passiva que o catálogo escreve traduzido; os termos do jogo ficam em inglês.
GAME_NAMES = {"Vontade dos Draíocht": "Will of the Draíocht"}


def write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"{path.relative_to(ROOT)}: {path.stat().st_size // 1024 + 1} KB")


def cached_atlas() -> dict:
    """O atlas do cache mesmo que o jogo tenha atualizado (`gamedata.atlas` releria o cliente)."""
    f = gamedata.GAME_DIR / "atlas.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.is_file() else gamedata.build()


def names(text: str) -> str:
    for old, new in GAME_NAMES.items():
        text = text.replace(old, new)
    return text


def mechanics(cat: dict) -> dict:
    rule = cat.get("regra_mestres") or gamedata.MASTER_RULE
    return {
        "groups": [{"id": k, "name": v} for k, v in cat["grupos"].items()],
        "mechanics": [{
            "id": m["id"], "name": m["nome"], "group": m["grupo"], "icon": m["icone_arte"], "summary": m["resumo"],
            "entry": m["entrada"], "outputs": m["saidas"], "levers": [names(x) for x in m["alavancas"]],
            "count": m["contar"], "verify": m["verificar"], "passives": [p["id"] for p in m["mestres"]],
        } for m in cat["mecanicas"]],
        "countAlways": cat["medir_base"],
        "masters": [{
            "id": m["id"], "title": m["titulo"], "icon": m["retrato_arte"], "unlock": m["libera"],
            "passives": [{"id": n["id"], "row": n["fileira"], "name": n["nome"], "icon": n["icone_arte"],
                          "text": [line for t in n["texto"] for line in t.split("\n")]} for n in m["passivas"]],
        } for m in cat["mestres"]],
        "rule": {"max": rule["pontos"], "onePerRow": bool(rule.get("uma_por_fileira"))},
    }


def strategies() -> list[dict]:
    """As estratégias do autor com os nomes de campo da página."""
    out = []
    for s in mecanicas._load():
        # A página não tem campo de waystone nem de subárvore: vão para a entrada e para as notas.
        entry = "\n".join(x for x in (s.get("entrada"), s.get("waystone") and f"Waystone: {s['waystone']}") if x)
        trees = [f"{k}: {v}" for k, v in (s.get("subarvores") or {}).items()]
        notes = "\n\n".join(x for x in (s.get("notas"), trees and "Atlas\n" + "\n".join(trees)) if x)
        out.append({
            "id": s["id"], "name": s["nome"], "state": STATES.get(s.get("estado", "ideia"), "ideia"),
            "mechanics": s.get("mecanicas") or [], "master": s.get("mestre") or "", "passives": s.get("passivas") or [],
            "entry": entry, "tablets": s.get("tabuas") or "", "build": s.get("build") or "",
            "publicSource": "", "publicDate": "", "notes": notes,
            "created": s.get("criada") or "", "updated": s.get("atualizada") or "",
        })
    return out


def art(data: dict) -> dict[str, str]:
    """Converte só o que a página usa; devolve {chave: arquivo}."""
    sizes = {m["icon"]: 96 for m in data["mechanics"]}
    sizes |= {p["icon"]: 96 for m in data["masters"] for p in m["passives"]}
    sizes |= {m["icon"]: 160 for m in data["masters"]}
    dest = HERE / "art"
    dest.mkdir(exist_ok=True)
    index = {}
    for key, size in sorted((k, s) for k, s in sizes.items() if k):
        src = gamedata.art_file(key)
        if not src:
            print(f"sem imagem no cache: {key}")
            continue
        with Image.open(src) as im:
            im = im.convert("RGBA")
            im.thumbnail((size, size), Image.LANCZOS)
            im.save(dest / f"{key}.webp", quality=86, method=6)
        index[key] = f"{key}.webp"
    return index


def main() -> int:
    atlas = cached_atlas()
    gamedata.atlas = lambda refresh=False: atlas
    data = mechanics(mecanicas.catalogo(com_precos=False))
    write(HERE / "data" / "mechanics.json", data)
    index = art(data)
    write(HERE / "art" / "index.json", index)
    rows = strategies()
    if rows:
        write(HERE / "private" / "strategies.json", rows)
    print(f"{len(data['mechanics'])} mecânicas, {len(data['masters'])} mestres, {len(index)} ícones, "
          f"{len(rows)} estratégias do autor")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
