#!/usr/bin/env python
"""Arte e fontes da interface do jogo para a página: lê o cliente do PoE 2 instalado e grava em ui/art/ui/ (fora do git).

Uso: python tools/build_ui_art.py [ui/art]
Sem o cliente a página continua funcionando: o CSS tem cores e fontes de reserva para cada peça.
Os arquivos são da Grinding Gear Games: servem só à página local e não podem ser commitados nem publicados.
"""
import json
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from src.farm import gamedata  # noqa: E402  (só leitura: extrator do cliente que o Finder já usa)

UI = "art/textures/interface/2d/2dart/uiimages/"
FONTS = {"fontin-regular": "Fontin", "fontin-bold": "Fontin", "fontin-italic": "Fontin", "fontin-smallcaps": "FontinSC"}

# nome na página -> arquivo do cliente (sem a pasta e a extensão)
SINGLE = {
    "leather": "ingame/stashtabwindow/stashtabbg", "gothic": "common/panelbottom", "doll": "ingame/inventorypanel/inventorypanelupperbackground",
    "crest": "common/windowtitlebarcenterpiece", "divider": "common/fourdividerlongyellow",
    "cell": "ingame/inventorypanel/inventorysquare", "ring": "ingame/inventorypanel/inventorypanelringslot",
    "check-on": "common/checkboxsquarechecked", "check-off": "common/checkboxsquareunchecked",
    "radio-on": "common/checkboxchecked", "radio-off": "common/checkboxunchecked",
    "tab-on": "ingame/inventorypanel/tabcosmeticsactive", "tab-off": "ingame/inventorypanel/tabinventoryinactive",
    "tab-hover": "ingame/inventorypanel/tabinventoryactivehover",
    "medal-frame": "ingame/worldpanelquestframe", "popup": "common/popupframe", "charms": "ingame/inventorypanel/inventorypanelcharmslots3x1",
    "flask-life": "ingame/inventorypanel/inventorypanelpotionlifeleft", "flask-mana": "ingame/inventorypanel/inventorypanelpotionmanaright",
    "act1": "common/romannumeral1", "act2": "common/romannumeral2", "act3": "common/romannumeral3", "act4": "common/romannumeral4", "act5": "common/romannumeral5",
}
SINGLE.update({f"socket-{c}": f"ingame/skillpanel/skillssocket{c}" for c in ("red", "green", "blue", "white", "empty")})
SINGLE.update({f"support-{c}": f"ingame/skillpanel/supportsocket{c}" for c in ("red", "green", "blue", "white")})
SINGLE["support-empty"] = "ingame/skillpanel/supportsocketemptypng"
# esquerda + meio + direita numa imagem só, para `border-image`
ROWS = {f"btn-{to}": f"common/buttongeneric{at}" for to, at in (("normal", "normal"), ("hover", "hover"), ("down", "pressed"))}
ROWS.update({f"gold-{to}": f"common/buttonorange{at}" for to, at in (("normal", "normal"), ("hover", "hover"), ("down", "pressed"))})
ROWS.update({f"red-{to}": f"common/buttonred{at}" for to, at in (("normal", "normal"), ("hover", "hover"))})
ROWS["titlebar"] = "common/windowtitlebar"
ROWS.update({f"head-{r}": f"ingame/itemsheader{r}singleline" for r in ("rare", "unique")})
ROWS.update({f"head-{r}": f"ingame/itemsheader{r}" for r in ("white", "magic", "gem", "currency")})
# cantos e lados numa imagem só, para `border-image`
FRAMES = {"frame": "common/ornate", "frame-small": "common/smallornate"}
ITEMS = {f"map{n}": f"art/2ditems/maps/endgamemaps/endgamemap{n}.dds" for n in (5, 10, 15, 16)}
ITEMS |= {"trial-chaos": "art/2ditems/maps/ultimatumtrialbase.dds", "pinnacle": "art/2ditems/questitems/pinnaclekey1.dds",
          "uber": "art/2ditems/questitems/uberpinnaclekey1.dds"}
ATLAS = ("abyss", "breach", "delirium", "expedition", "ritual", "mapboss", "mapbossspecial")

RAIL = 4


def barya() -> str | None:
    """O desenho da Djinn Barya, pelo nome do item nos dados do RePoE do Finder."""
    f = ROOT / "data" / "assets" / "base_items.min.json"
    if not f.is_file():
        return None
    for item in json.loads(f.read_text(encoding="utf-8")).values():
        if item.get("name") == "Djinn Barya":
            return (item.get("visual_identity") or {}).get("dds_file", "").lower() or None
    return None


def main() -> int:
    out = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "art") / "ui"
    items = dict(ITEMS)
    if (b := barya()):
        items["trial-sekhemas"] = b
    sides = ("left", "middle", "right")
    around = ("topleft", "topright", "bottomleft", "bottomright")
    want = [f"{UI}{p}.dds" for p in SINGLE.values()]
    want += [f"{UI}{p}{s}.dds" for p in ROWS.values() for s in sides]
    want += [f"{UI}{p}{s}.dds" for p in FRAMES.values() for s in around]
    want += list(items.values()) + [f"art/2dart/fonts/{f}.ttf" for f in FONTS]
    missing = []
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        for i in range(0, len(want), 60):
            gamedata.extract(want[i:i + 60], tmp)
        out.mkdir(parents=True, exist_ok=True)

        def load(path, trim=False):
            f = tmp / path
            if not f.is_file():
                missing.append(path)
                return None
            im = Image.open(f).convert("RGBA")
            # as peças de emendar têm folga transparente em volta; sem cortar, a emenda aparece
            return im.crop(im.getchannel("A").getbbox()) if trim else im

        def save(name, im):
            im.save(out / f"{name}.webp", quality=92, method=5)

        for name, p in SINGLE.items():
            if (im := load(f"{UI}{p}.dds")):
                if name == "leather":  # a textura tem a borda da janela do jogo; no fundo da página ela viraria uma faixa
                    im = im.crop((60, 60, im.width - 60, im.height - 60))
                save(name, im)
        for name, p in items.items():
            if (im := load(p)):
                save(name, im)
        # o cliente só tem algarismos até V; o do Ato 6 junta o V e o I dele
        five, one = (Image.open(out / f"{n}.webp").convert("RGBA") for n in ("act5", "act1"))
        parts = [im.crop(im.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox()) for im in (five, one)]
        height = max(im.height for im in parts)
        six = Image.new("RGBA", (sum(im.width for im in parts), height))
        six.paste(parts[0], (0, height - parts[0].height))
        six.paste(parts[1], (parts[0].width, height - parts[1].height))
        canvas = Image.new("RGBA", five.size)
        six.thumbnail(five.size, Image.LANCZOS)
        canvas.paste(six, ((five.width - six.width) // 2, (five.height - six.height) // 2))
        save("act6", canvas)
        slices = {}
        for name, p in ROWS.items():
            parts = [load(f"{UI}{p}{s}.dds", True) for s in sides]
            if not all(parts):
                continue
            height = min(i.height for i in parts)
            row = Image.new("RGBA", (sum(i.width for i in parts), height))
            x = 0
            for im in parts:
                row.paste(im, (x, 0))
                x += im.width
            slices[name] = [parts[0].width, parts[2].width, height]
            save(name, row)
        for name, p in FRAMES.items():
            im = {s: load(f"{UI}{p}{s}.dds", True) for s in around}
            if not all(im.values()):
                continue
            # o trilho entre os cantos sai da ponta de cada canto: as peças de lado vêm com um calço preto e meio deslocadas
            c = im["topleft"].size
            sheet = Image.new("RGBA", (c[0] * 2 + RAIL, c[1] * 2 + RAIL))
            far = (sheet.width - c[0], sheet.height - c[1])
            for k, x, y in (("topleft", 0, 0), ("topright", far[0], 0), ("bottomleft", 0, far[1]), ("bottomright", far[0], far[1])):
                sheet.paste(im[k], (x, y))
            end = 6
            for x in range(c[0] - end, far[0] + end):
                sheet.paste(im["topleft"].crop((c[0] - end, 0, c[0] - end + 1, c[1])), (x, 0))
                sheet.paste(im["bottomleft"].crop((c[0] - end, 0, c[0] - end + 1, c[1])), (x, far[1]))
            for y in range(c[1] - end, far[1] + end):
                sheet.paste(im["topleft"].crop((0, c[1] - end, c[0], c[1] - end + 1)), (0, y))
                sheet.paste(im["topright"].crop((0, c[1] - end, c[0], c[1] - end + 1)), (far[0], y))
            slices[name] = [c[0], c[1], sheet.width]
            save(name, sheet)
        for f in FONTS:
            src = tmp / f"art/2dart/fonts/{f}.ttf"
            if src.is_file():
                (out / f"{f}.ttf").write_bytes(src.read_bytes())
            else:
                missing.append(src.name)
    # os ícones do atlas o Finder já tirou do cliente (página Farm); sem eles, a medalha mostra só o nome
    atlas = ROOT / "data" / "cache" / "farm" / "game" / "art"
    for n in ATLAS:
        src = atlas / f"atlasiconcontent{n}.png"
        if src.is_file():
            Image.open(src).convert("RGBA").save(out / f"atlas-{n}.webp", quality=92)
        else:
            missing.append(src.name)
    (out / "slices.json").write_text(json.dumps(slices, indent=1), encoding="utf-8")
    print(f"arte da interface: {len(list(out.glob('*.webp')))} peças em {out}" + (f"; faltaram {missing}" if missing else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
