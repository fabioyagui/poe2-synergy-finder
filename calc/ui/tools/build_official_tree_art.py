"""Arte da árvore para a cópia pública, só com o que a GGG distribui para ferramentas.

Uso: git clone --depth 1 https://github.com/grindinggear/poe2-skilltree-export <pasta>
     python ui/tools/build_official_tree_art.py <pasta>

Lê as folhas de <pasta>/assets e escreve ui/art-official/ no mesmo formato de build_tree_art.py (que js/tree-art.js lê).
Não abre arquivo do jogo nem do PoB. O que o pacote não traz (molduras por ascendência) usa a moldura geral dele.
A pasta de saída fica fora do git: a arte é da Grinding Gear Games.
"""
import json
import sys
from pathlib import Path

from PIL import Image

from build_tree_art import pack

UI = Path(__file__).resolve().parents[1]
STATE = {"Allocated": "Allocated", "CanAllocate": "CanAllocate", "Normal": "Unallocated"}


def pieces(assets, sheet):
    data = json.loads((assets / f"{sheet}.json").read_text(encoding="utf-8"))
    image = Image.open(assets / data["meta"]["image"]).convert("RGBA")
    k = image.width / data["meta"]["size"]["w"]
    out = {}
    for name, row in data["frames"].items():
        r = row["frame"]
        out[name.split(":", 1)[1]] = image.crop([round(v * k) for v in (r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])])
    return out


def key(path):
    return path.lower().rsplit(".", 1)[0]


def main():
    assets, out = Path(sys.argv[1]) / "assets", UI / "art-official"
    data = json.loads((assets.parent / "data.json").read_text(encoding="utf-8"))
    tree = json.loads((UI / "data/index/tree.json").read_text(encoding="utf-8"))
    out.mkdir(exist_ok=True)

    lit = {key(n): im for n, im in pieces(assets, "skills").items()}
    drawn = {key(n): im for n, im in pieces(assets, "mastery-effect-active").items()}
    icons = {n: lit[key(n)] for n in tree["icons"] if key(n) in lit}
    patterns = {n: drawn[key(n + ".png")] for n in tree["patterns"] if key(n + ".png") in drawn}
    frames = {**pieces(assets, "frame"), **pieces(assets, "jewel")}
    if "AscendancyStartNode" in frames:
        frames["AscendancyMiddle"] = frames["AscendancyStartNode"]

    sheets, rects = {}, {}
    sheets["icons-on"], rects["icons"] = pack(icons, 1360)
    sheets["frames"], rects["frames"] = pack(frames, 1024)
    sheets["patterns"], rects["patterns"] = pack(patterns, 2048)
    centers = {}
    for c in data["classes"]:
        name = f"background-{c['name'].lower()}"
        if not (assets / f"{name}.json").exists():
            continue
        art = pieces(assets, name)
        for i, who in enumerate([c["name"], *(a["name"] if isinstance(a, dict) else a for a in c["ascendancies"])]):
            image = art.get(f"Class{i}")
            if not who or not image or image.getextrema()[3][1] == 0:  # ascendência que ainda não saiu vem sem nome
                continue
            slug = "center-" + "".join(ch if ch.isalnum() else "-" for ch in who.lower())
            sheets[slug], centers[who] = image, slug
            for size, kind in (("Large", "Notable"), ("Small", "Normal")):
                for state, theirs in STATE.items():
                    same = rects["frames"].get(f"{who}Frame{'Notable' if size == 'Large' else ''}{theirs}")
                    rects["frames"][f"{who}Frame{size}{state}"] = same or rects["frames"][f"AscendancyFrame{kind}{theirs}"]
    ring = pieces(assets, "group-background")
    sheets["ring"], sheets["ring-active"] = ring["MainCircle"], ring["MainCircleActive"]

    for old in out.iterdir():
        old.unlink()
    for name, image in sheets.items():
        image.save(out / f"{name}.webp", "WEBP", quality=88, method=4)
    (out / "art.json").write_text(json.dumps({"version": "official", **rects, "centers": centers}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    size = sum(f.stat().st_size for f in out.iterdir()) / 1e6
    print(f"arte oficial: {len(icons)}/{len(tree['icons'])} ícones, {len(patterns)}/{len(tree['patterns'])} desenhos, {len(centers)} centros, {size:.1f} MB")
    print("sem peça no pacote:", ", ".join([n for n in [*tree["icons"], *tree["patterns"]] if n not in icons and n not in patterns][:40]))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
