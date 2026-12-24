"""Ícones de debuff e a fonte dos números do jogo para o módulo Dummy: lê o cliente do PoE 2 instalado e grava em art/ (fora do git).

Uso: python ui/modules/dummy/build_icons.py   (ui/build.sh já chama)
O par debuff -> ícone é o das tabelas `buffdefinitions` e `buffvisuals` do cliente 1.0. Heavy Stunned e Crushed não têm
ícone próprio lá. Sem a pasta art/ a página mostra o nome do debuff.
Os arquivos são da Grinding Gear Games: servem só à página local e não podem ser commitados nem publicados.
"""
import json
import sys
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[3]))
from src.farm import gamedata  # noqa: E402

BUFF, SKILL = "art/2dart/bufficons/", "art/2dart/skillicons/"
FRAME = "art/textures/interface/2d/2dart/uiimages/ingame/"
WANT = {
    "breaking": BUFF + "armourbreak1bufficon", "armour": BUFF + "armourbreak2bufficon", "sundered": BUFF + "sunderedarmourbufficon",
    "intimidated": BUFF + "intimidate", "unnerved": BUFF + "unnerve", "maimed": BUFF + "maimbuff", "blinded": BUFF + "buffblinded",
    "dazed": BUFF + "dazeddebufficon2", "shocked": BUFF + "buffshocked", "chilled": BUFF + "buffchilled", "frozen": BUFF + "bufffrozen",
    "electrocuted": BUFF + "statuselectrocuted", "pinned": BUFF + "statuspinned", "fire": BUFF + "resistfire", "cold": BUFF + "resistcold",
    "lightning": BUFF + "resistlightning", "ignited": BUFF + "buffonfire", "bleeding": BUFF + "buffbleed", "poisoned": SKILL + "iconpoisoned",
    "Elemental Weakness": SKILL + "elementalweakness", "Despair": SKILL + "despair", "Enfeeble": SKILL + "enfeeble",
    "Temporal Chains": SKILL + "temporalchains", "Vulnerability": SKILL + "vulnerability",
    "frame": FRAME + "debuff", "timer": FRAME + "bufftimer",
}


def main() -> int:
    out = HERE / "art"
    out.mkdir(exist_ok=True)
    found, missing = {}, []
    with tempfile.TemporaryDirectory() as tmp:
        big = {k: "/4k/".join(v.rsplit("/", 1)) for k, v in WANT.items()}
        gamedata.extract([f"{p}.dds" for p in [*WANT.values(), *big.values()]], Path(tmp))
        for name, path in WANT.items():
            f = next((f for p in (big[name], path) if (f := Path(tmp) / f"{p}.dds").is_file()), None)
            if not f:
                missing.append(name)
                continue
            im = Image.open(f).convert("RGBA")
            im = im.crop(im.getchannel("A").getbbox())  # as texturas têm folga transparente à direita e embaixo
            file = f"{name.lower().replace(' ', '-')}.webp"
            im.save(out / file, quality=92, method=5)
            found[name] = file
    font = "art/2dart/fonts/optimusprincepssemibold.ttf"
    with tempfile.TemporaryDirectory() as tmp:
        gamedata.extract([font], Path(tmp))
        if (f := Path(tmp) / font).is_file():
            (out / "figures.ttf").write_bytes(f.read_bytes())
    (out / "icons.json").write_text(json.dumps(found), encoding="utf-8")
    print(f"ícones de debuff: {len(found)}" + (f"; faltaram {missing}" if missing else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
