"""Monta a cópia pública da página em ui/dist, pronta para uma hospedagem de arquivos estáticos.

Uso: python ui/tools/publish.py [--with-game-art] [--with-trade] [--squire] [--build ARQUIVO]   (depois de ui/build.ps1 ou ui/build.sh)

Por padrão sai sem nada que dependa de permissão da GGG além dos textos e números do jogo:
- sem a arte e as fontes do cliente (ui/art, modules/*/art), sem as imagens de itens de terceiros (js/site.js);
- a árvore usa só a arte do pacote que a GGG publica (ui/art-official, de build_official_tree_art.py);
- sem a lista de filtros do trade: os botões de busca no mercado somem.
As pastas private/ (as estratégias de farm do autor) só vão com --with-game-art, a cópia privada.
O conector de IA (modules/ai), o Trade local (modules/trade) e a faixa de câmbio (modules/exchange) nunca vão: eles falam com programas neste PC.
--squire leva o equipamento do Squire do último personagem importado no PoB deste PC, e --build a build que a página abre
quando está vazia: só para uma cópia privada, e por isso exigem --with-game-art, que o site público nunca usa.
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
PAGE = ["index.html", "licenses.txt", "icon.svg", "css", "img", "js", "i18n", "modules", "pkg", "data"]
TREE = "art-official"
KEEP = {".html", ".txt", ".css", ".js", ".json", ".wasm", ".webp", ".svg"}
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
    ap.add_argument("--squire", action="store_true", help="leva o equipamento do seu Squire (só para uma cópia privada)")
    ap.add_argument("--build", type=Path, help="build que a página abre quando está vazia (só para uma cópia privada)")
    args = ap.parse_args()
    if (args.squire or args.build) and not args.with_game_art:
        sys.exit("--squire e --build são só para a cópia privada: use com --with-game-art")
    page = PAGE + (["art"] if args.with_game_art else [TREE])
    missing = [n for n in page if not (UI / n).exists()]
    if missing:
        sys.exit(f"falta {', '.join(missing)}: rode ui/build.ps1 (ou build.sh) e build_official_tree_art.py antes")
    OUT.mkdir(exist_ok=True)
    for old in OUT.iterdir():  # esvazia em vez de apagar: um servidor pode estar aberto na pasta
        shutil.rmtree(old) if old.is_dir() else old.unlink()
    for name in page:
        source = UI / name
        for f in [source] if source.is_file() else sorted(source.rglob("*")):
            rel = f.relative_to(UI)
            if rel.parts[:2] == ("modules", "radar"):  # a sessão Twitch pertence ao servidor local
                continue
            art = "art" in rel.parts
            if not f.is_file() or rel.parts[:2] in (("modules", "ai"), ("modules", "trade"), ("modules", "exchange")) or ((art or "private" in rel.parts) and not args.with_game_art):
                continue
            if f.suffix not in KEEP and not (art and f.suffix == ".ttf"):
                continue
            (OUT / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(f, OUT / rel)
    main_js = OUT / "js/main.js"
    text = main_js.read_text(encoding="utf-8")
    assert text.count("MODULES = ['dummy', 'craft', 'farm', 'ai']") == 1
    main_js.write_text(text.replace("MODULES = ['dummy', 'craft', 'farm', 'ai']", "MODULES = ['dummy', 'craft', 'farm']"), encoding="utf-8", newline="\n")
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
        assert text.count("TREE_ART = 'art/'") == 1
        text = text.replace("GAME_ART = true", "GAME_ART = false").replace("TREE_ART = 'art/'", f"TREE_ART = '{TREE}/'")
        site.write_text(text, encoding="utf-8", newline="\n")
        page = OUT / "index.html"  # o autor não divulga o site: quem tem o link abre, os buscadores não listam
        text = page.read_text(encoding="utf-8")
        assert text.count("<meta name=\"theme-color\"") == 1
        page.write_text(text.replace("<meta name=\"theme-color\"", "<meta name=\"robots\" content=\"noindex, nofollow\">\n<meta name=\"theme-color\""), encoding="utf-8", newline="\n")
    if args.squire:
        sys.path.insert(0, str(UI))
        from serve import squire
        kit = squire() or sys.exit("o arquivo do PoB não tem equipamento de Squire")
        (OUT / "data/squire.json").write_text(json.dumps(kit, ensure_ascii=False), encoding="utf-8")
        site = OUT / "js/site.js"
        text = site.read_text(encoding="utf-8")
        assert text.count("OWN_SQUIRE = null") == 1
        site.write_text(text.replace("OWN_SQUIRE = null", "OWN_SQUIRE = 'data/squire.json'"), encoding="utf-8", newline="\n")
    if args.build:
        build = json.loads(args.build.read_text(encoding="utf-8"))
        (OUT / "data/build.json").write_text(json.dumps(build, ensure_ascii=False), encoding="utf-8")
        site = OUT / "js/site.js"
        text = site.read_text(encoding="utf-8")
        assert text.count("OWN_BUILD = null") == 1
        site.write_text(text.replace("OWN_BUILD = null", "OWN_BUILD = 'data/build.json'"), encoding="utf-8", newline="\n")
    check(args)


def check(args):
    files = [f for f in OUT.rglob("*") if f.is_file()]
    bad = [f"{f.relative_to(OUT)} passa de 25 MiB" for f in files if f.stat().st_size > LIMIT]
    if not args.with_game_art:
        bad += [f"{f.relative_to(OUT)} é particular" for f in files if "private" in f.relative_to(OUT).parts]
        bad += [f"{f.relative_to(OUT)} é arte do jogo" for f in files if "art" in f.relative_to(OUT).parts or f.suffix == ".ttf"]
        bad += [f"{f.relative_to(OUT)} ainda aponta para a arte" for f in files if f.suffix == ".css" and ART_URL.search(f.read_text(encoding="utf-8"))]
    home = str(Path.home()).lower()
    marks = {home.encode(), home.replace("\\", "/").encode(), home.replace("\\", "\\\\").encode()}
    bad += [f"{f.relative_to(OUT)} tem um caminho deste PC" for f in files if any(m in f.read_bytes().lower() for m in marks)]
    if "affiliated with or endorsed by Grinding Gear Games" not in (OUT / "index.html").read_text(encoding="utf-8"):
        bad.append("index.html sem o aviso da GGG")
    if bad:
        sys.exit("não publicar:\n- " + "\n- ".join(bad))
    print(f"{OUT}: {len(files)} arquivos, {sum(f.stat().st_size for f in files) / 1e6:.1f} MB")


main()
