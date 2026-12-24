"""Monta a cópia pública da página em ui/dist, pronta para uma hospedagem de arquivos estáticos.

Uso: python ui/tools/publish.py [--with-game-art] [--with-trade]   (depois de ui/build.ps1 ou ui/build.sh)

Por padrão sai sem nada que dependa de permissão da GGG além dos textos e números do jogo:
- sem a arte e as fontes do cliente (ui/art, modules/*/art), sem as imagens de itens de terceiros (js/site.js);
- sem a lista de filtros do trade: os botões de busca no mercado somem.
A pasta é refeita a cada vez; nada é enviado para lugar nenhum.
"""
import argparse
import json
import re
import shutil
import sys
from pathlib import Path

UI = Path(__file__).resolve().parents[1]
OUT = UI / "dist"
PAGE = ["index.html", "licenses.txt", "css", "js", "i18n", "modules", "pkg", "data"]
KEEP = {".html", ".txt", ".css", ".js", ".json", ".wasm", ".webp"}
LIMIT = 25 * 1024 * 1024  # por arquivo, no Cloudflare Pages
ART_URL = re.compile(r"url\((['\"]?)(?:\.\./)*art/[^)]*\)")


def strip_css(text):
    """Tira as fontes e as imagens do cliente; as cores de reserva do CSS ficam."""
    text = re.sub(r"@font-face\s*\{[^}]*\}", lambda m: "" if ART_URL.search(m[0]) else m[0], text)
    return ART_URL.sub("none", text)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--with-game-art", action="store_true", help="leva a arte do jogo (só com permissão da GGG)")
    ap.add_argument("--with-trade", action="store_true", help="leva a lista de filtros do trade")
    args = ap.parse_args()
    missing = [n for n in PAGE if not (UI / n).exists()]
    if missing:
        sys.exit(f"falta {', '.join(missing)}: rode ui/build.ps1 (ou build.sh) antes")
    OUT.mkdir(exist_ok=True)
    for old in OUT.iterdir():  # esvazia em vez de apagar: um servidor pode estar aberto na pasta
        shutil.rmtree(old) if old.is_dir() else old.unlink()
    for name in PAGE + (["art"] if args.with_game_art else []):
        source = UI / name
        for f in [source] if source.is_file() else sorted(source.rglob("*")):
            rel = f.relative_to(UI)
            art = "art" in rel.parts
            if not f.is_file() or (art and not args.with_game_art):
                continue
            if f.suffix not in KEEP and not (art and f.suffix == ".ttf"):
                continue
            (OUT / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(f, OUT / rel)
    if not args.with_trade:
        (OUT / "data/index/trade.json").unlink(missing_ok=True)
        path = OUT / "data/manifest.json"
        manifest = json.loads(path.read_text(encoding="utf-8"))
        manifest["index"] = [n for n in manifest["index"] if n != "trade"]
        path.write_text(json.dumps(manifest, ensure_ascii=False), encoding="utf-8")
    if not args.with_game_art:
        for f in OUT.rglob("*.css"):
            f.write_text(strip_css(f.read_text(encoding="utf-8")), encoding="utf-8", newline="\n")
        site = OUT / "js/site.js"
        text = site.read_text(encoding="utf-8")
        assert text.count("GAME_ART = true") == 1
        site.write_text(text.replace("GAME_ART = true", "GAME_ART = false"), encoding="utf-8", newline="\n")
    check(args)


def check(args):
    files = [f for f in OUT.rglob("*") if f.is_file()]
    bad = [f"{f.relative_to(OUT)} passa de 25 MiB" for f in files if f.stat().st_size > LIMIT]
    if not args.with_game_art:
        bad += [f"{f.relative_to(OUT)} é arte do jogo" for f in files if "art" in f.relative_to(OUT).parts or f.suffix == ".ttf"]
        bad += [f"{f.relative_to(OUT)} ainda aponta para a arte" for f in files if f.suffix == ".css" and ART_URL.search(f.read_text(encoding="utf-8"))]
    if "affiliated with or endorsed by Grinding Gear Games" not in (OUT / "index.html").read_text(encoding="utf-8"):
        bad.append("index.html sem o aviso da GGG")
    if bad:
        sys.exit("não publicar:\n- " + "\n- ".join(bad))
    print(f"{OUT}: {len(files)} arquivos, {sum(f.stat().st_size for f in files) / 1e6:.1f} MB")


main()
