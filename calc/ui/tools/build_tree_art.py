"""Arte da árvore de passivas para a interface. Uso: python build_tree_art.py <ui/art>

Lê as texturas de TreeData/<versão>/*.dds.zst do PoB instalado (caminho em data/pob/engine_config.json) e escreve
folhas .webp e o art.json com a posição de cada peça. A arte é da Grinding Gear Games: a pasta de saída fica fora do
git e é refeita em cada máquina. Só roda de novo quando a árvore do PoB ou este arquivo mudam.
"""
import compression.zstd
import functools
import io
import json
import pathlib
import struct
import sys
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

TREE_VERSION = "1_0"
GAP = 8            # folga entre peças: a folha reduzida a 1/4 não mistura vizinhas
PATTERN = 384      # lado do desenho de mastery na folha (o original tem cerca de 776)
BLOCK = {71: 8, 98: 16}  # DXGI: BC1 e BC7, bytes por bloco de 4x4


class Textures:
    def __init__(self, folder, coords):
        self.folder = folder
        self.where = {}
        for file, names in coords.items():
            for name, at in names.items():
                if not file.startswith("skills-disabled"):  # iguais às acesas; a página escurece
                    self.where[name.lower()] = (file, at)

    @functools.lru_cache(maxsize=None)
    def sheet(self, file):
        return compression.zstd.decompress((self.folder / file).read_bytes())

    def get(self, name):
        found = self.where.get(name.lower())
        if not found:
            return None
        file, at = found
        layer, crop = (at[4], at[:4]) if isinstance(at, list) else (at, None)
        data = self.sheet(file)
        height, width = struct.unpack("<II", data[12:20])
        mips = struct.unpack("<I", data[28:32])[0]
        block = BLOCK[struct.unpack("<I", data[128:132])[0]]
        sizes = [max(1, ((width >> k) + 3) // 4) * max(1, ((height >> k) + 3) // 4) * block for k in range(mips)]
        start = 148 + (layer - 1) * sum(sizes)
        head = bytearray(data[:148])
        head[28:32] = head[140:144] = struct.pack("<I", 1)  # uma imagem, sem mipmaps
        image = Image.open(io.BytesIO(bytes(head) + data[start:start + sizes[0]])).convert("RGBA")
        return image.crop((crop[0], crop[1], crop[0] + crop[2], crop[1] + crop[3])) if crop else image


def pack(images, width):
    """Prateleiras, da peça mais alta para a mais baixa. Devolve a folha e {nome: [x, y, w, h]}."""
    rects, x, y, row = {}, 0, 0, 0
    for name, im in sorted(images.items(), key=lambda kv: (-kv[1].height, kv[0])):
        if x + im.width > width:
            x, y, row = 0, y + row, 0
        rects[name] = [x, y, im.width, im.height]
        x += -(-(im.width + GAP) // 4) * 4
        row = max(row, -(-(im.height + GAP) // 4) * 4)
    sheet = Image.new("RGBA", (width, y + row))
    for name, im in images.items():
        sheet.paste(im, tuple(rects[name][:2]))
    return sheet, rects


def main():
    out = pathlib.Path(sys.argv[1])
    root = pathlib.Path(__file__).resolve().parents[3]
    cfg = json.loads((root / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    folder = pathlib.Path(cfg["pob_src_path"]) / "TreeData" / TREE_VERSION
    tree_path, index = folder / "tree.json", out / "art.json"
    if index.exists() and index.stat().st_mtime > max(tree_path.stat().st_mtime, pathlib.Path(__file__).stat().st_mtime):
        print("arte da árvore: em dia")
        return
    out.mkdir(parents=True, exist_ok=True)
    index.unlink(missing_ok=True)
    tree = json.loads(tree_path.read_text(encoding="utf-8"))
    tex = Textures(folder, tree["ddsCoords"])

    icons, patterns, special = set(), set(), set()
    for n in tree["nodes"].values():
        special.update((n.get("nodeOverlay") or {}).values())  # molduras próprias: missão, anoint, Voices
        options = n.get("options") or {}
        for v in [n, *(options.values() if isinstance(options, dict) else options)]:
            if v.get("icon") and not n.get("isOnlyImage"):
                icons.add(v["icon"])
            if v.get("activeEffectImage"):
                patterns.add(v["activeEffectImage"])
    missing = []

    def load(names):
        got = {}
        for name in sorted(names):
            image = tex.get(name)
            if image is None:
                missing.append(name)
            else:
                got[name] = image
        return got

    on = load(icons)
    frames = load(special)
    for file, names in tree["ddsCoords"].items():
        for name in names:
            if (file.startswith("group-background") and ("Frame" in name or name == "AscendancyMiddle") and "/" not in name) or file.startswith("jewel-sockets"):
                frames[name] = tex.get(name)
    art = {name: im.resize((PATTERN, round(PATTERN * im.height / im.width)), Image.LANCZOS) for name, im in load(patterns).items()}

    sheets, rects = {}, {}
    sheets["icons-on"], rects["icons"] = pack(on, 2720)
    sheets["frames"], rects["frames"] = pack(frames, 2048)
    sheets["patterns"], rects["patterns"] = pack(art, 3136)
    centers = {}
    for c in tree["classes"]:
        for who in [c, *c["ascendancies"]]:
            image = who.get("background") and tex.get(who["background"]["image"])
            if image:
                key = "center-" + "".join(ch if ch.isalnum() else "-" for ch in who["name"].lower())
                sheets[key], centers[who["name"]] = image, key
    for key, name in (("ring", "BGTree"), ("ring-active", "BGTreeActive")):
        sheets[key] = tex.get(name).resize((2000, 2000), Image.LANCZOS)

    def save(item):
        path = out / f"{item[0]}.webp"
        item[1].save(path, "WEBP", quality=88, method=2)
        return path.stat().st_size

    with ThreadPoolExecutor(4) as pool:
        total = sum(pool.map(save, sheets.items()))
    index.write_text(json.dumps({"version": TREE_VERSION, **rects, "centers": centers}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    print(f"arte da árvore: {len(on)} ícones, {len(frames)} molduras, {len(art)} desenhos, {len(centers)} centros, {total / 1e6:.1f} MB")
    if missing:
        print(f"sem textura no PoB: {', '.join(missing)}", file=sys.stderr)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    main()
