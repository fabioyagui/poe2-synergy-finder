"""Folha com a imagem de cada gem, tirada do cliente do PoE 2 instalado (fora do git: a arte é da Grinding Gear Games).

Uso: python calc/ui/tools/build_gem_art.py calc/gamedata/1.0 calc/ui/art

Sai `gems.webp` (células de CELL px) e `gems.json` {nome da gem: posição na folha}. A imagem é a do item da gem
(BaseItemTypes -> ItemVisualIdentity). Gem sem imagem de item no jogo (skill de ascendência ou de item, que usa a peça
em branco) fica com o ícone da skill (RePoE `icon_dds_file`).

Sai também `minions/`: o retrato do Squire e a ilustração de cada skill que invoca minion, para a aba Companions. O jogo
não tem retrato 2D dos outros monstros. Em `gems.json`, `minions` liga o nome do minion à imagem e `summons`, a gem.
"""
import json
import pathlib
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))

from PIL import Image  # noqa: E402

from src.farm import datc64, gamedata  # noqa: E402

CELL = 64
COLUMNS = 32
BLANK = "blankgem"
LAYOUT = 2  # muda quando muda o que este script grava
SQUIRE = "art/textures/interface/2d/2dart/uiimages/ingame/skillpanel/skillpanelpopup/mercenarycompanion/4k/squirecompanionportrait.dds"


def skill_icons():
    """{id do item da gem: ícone da skill} do RePoE mais novo que o Finder baixou."""
    found = sorted((ROOT / "data" / "raw" / "snapshots").glob("*/skill_gems.min.json"), key=lambda p: p.stat().st_mtime)
    if not found:
        return {}
    rows = json.loads(found[-1].read_text(encoding="utf-8"))
    return {k: v["icon_dds_file"] for k, v in rows.items() if v.get("icon_dds_file")}


def summons(data, icons, source):
    """({gem que invoca: ícone da skill}, {nome do minion: gem}) pelas listas de minions das skills."""
    monsters = json.loads((source.parent / "minions.json").read_text(encoding="utf-8"))["minions"]
    by_gem, by_minion = {}, {}
    for gem in data["gems"].values():
        names = [monsters[m]["name"] for m in (data["skills"].get(gem.get("granted_effect_id")) or {}).get("minion_list") or [] if m in monsters]
        icon = icons.get(gem.get("game_id"))
        if not icon or not (names or gem.get("gem_type") == "Minion" or "companion" in (gem.get("tags") or [])):
            continue
        by_gem.setdefault(gem["name"], gamedata.dds_path(icon))
        for name in names:
            by_minion.setdefault(name, gem["name"])
    return by_gem, by_minion


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    source, out = pathlib.Path(sys.argv[1]) / "skills.json", pathlib.Path(sys.argv[2])
    stamp = f"{gamedata.game_version()}-{source.stat().st_mtime_ns}-{CELL}-{LAYOUT}"
    index = out / "gems.json"
    if index.exists() and (out / "gems.webp").exists() and json.loads(index.read_text(encoding="utf-8")).get("stamp") == stamp:
        print("arte das gems: em dia")
        return
    data = json.loads(source.read_text(encoding="utf-8"))
    gems = data["gems"].values()
    icons = skill_icons()
    by_gem, by_minion = summons(data, icons, source)
    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        names = ("baseitemtypes", "itemvisualidentity")
        gamedata.extract([f"data/balance/{n}.datc64" for n in names], tmp)
        bases, looks = (datc64.read(tmp / f"data/balance/{n}.datc64", n, gamedata._spec()).rows() for n in names)
        art = {b["Id"]: looks[b["ItemVisualIdentityKey"]]["DDSFile"] for b in bases if "/Gem" in b["Id"] and b["ItemVisualIdentityKey"] is not None}
        want = {}  # nome -> caminhos, do melhor para a reserva
        for gem in gems:
            if not gem.get("name") or gem["name"] in want:
                continue  # nome repetido: vale a primeira, como no motor e no índice
            item = art.get(gem.get("game_id")) or ""
            paths = [p for p in (None if BLANK in item.lower() else item, icons.get(gem.get("game_id"))) if p]
            want[gem["name"]] = [gamedata.dds_path(p) for p in paths]
        paths = sorted({p for paths in want.values() for p in paths} | set(by_gem.values()) | {SQUIRE})
        parts = [paths[i:i + 150] for i in range(0, len(paths), 150)]  # a linha de comando do Windows tem limite
        with ThreadPoolExecutor(4) as pool:
            list(pool.map(lambda part: gamedata.extract(part, tmp), parts))
        cells, at, missing = [], {}, []
        place = {}
        for name, paths in sorted(want.items()):
            for p in paths:
                if p not in place:
                    try:
                        im = Image.open(tmp / p).convert("RGBA")
                    except (OSError, ValueError, NotImplementedError):
                        continue
                    im.thumbnail((CELL, CELL), Image.LANCZOS)
                    place[p] = len(cells)
                    cells.append(im)
                at[name] = place[p]
                break
            else:
                missing.append(name)
        (out / "minions").mkdir(parents=True, exist_ok=True)
        pictures = {}
        for name, p in {**by_gem, "Summon Squire": SQUIRE}.items():
            if not (tmp / p).is_file():
                continue
            im = Image.open(tmp / p).convert("RGBA")
            im = im.crop(im.getchannel("A").getbbox())
            pictures[name] = pathlib.Path(p).stem
            im.convert("RGB").save(out / "minions" / f"{pictures[name]}.webp", quality=92)
    rows = -(-len(cells) // COLUMNS)
    sheet = Image.new("RGBA", (COLUMNS * CELL, rows * CELL))
    for i, im in enumerate(cells):
        sheet.paste(im, (i % COLUMNS * CELL + (CELL - im.width) // 2, i // COLUMNS * CELL + (CELL - im.height) // 2))
    out.mkdir(parents=True, exist_ok=True)
    sheet.save(out / "gems.webp", quality=88)
    index.write_text(json.dumps({"stamp": stamp, "columns": COLUMNS, "rows": rows, "gems": at,
                                 "summons": pictures, "minions": {m: pictures[g] for m, g in by_minion.items() if g in pictures}}, ensure_ascii=False), encoding="utf-8")
    print(f"arte das gems: {len(at)} gems, {len(cells)} imagens, {(out / 'gems.webp').stat().st_size // 1024} KB; minions: {len(pictures)}; sem imagem: {len(missing)} {missing[:12]}")


if __name__ == "__main__":
    main()
