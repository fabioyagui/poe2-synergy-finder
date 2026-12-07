"""Dados e arte do atlas tirados do cliente do PoE 2 instalado (2026-12-07).

O que sai daqui vem do próprio jogo, não de guia:

- **Mestres do atlas** (`atlasclasspassiveclasses` e `atlasclasspassives`): Doryani, Hilda e Jado, 12 passivas cada,
  em 4 fileiras de 3 (coluna de fileira = `_90` no spec do PoB). O texto de cada passiva sai das stat descriptions do
  jogo (`atlas_stat_descriptions.csd` e os que ele inclui), em português quando o jogo tem a tradução.
- **Subárvores do atlas por mecânica** (`atlaspassiveskillsubtrees`): Breach, Expedition, Delirium, Ritual, Abyss,
  Incursion.
- **Ícones de conteúdo do atlas** (`endgamemapcontentvisualidentity`): o ícone que o mapa mostra para cada conteúdo.
- **Imagens**: os .dds do cliente convertidos para PNG (Pillow) em `data/cache/farm/game/art/`. A arte é da GGG; fica
  só no cache local (fora do git) para uso nesta ferramenta.

Extração com o `bun_extract_file` fixado do `pob_layer` e o `spec.lua` do Export do PoB (`pob-layer-src`). A regra
de escolha dos mestres (quantas passivas ativas, uma por fileira) não está nos dados: ver `MASTER_RULE`.
"""
from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

from src import pob_layer, storage
from src.farm import datc64

GAME_DIR = storage.DATA / "cache" / "farm" / "game"
ART_DIR = GAME_DIR / "art"
FORMAT = 1

TABLES = ("atlasclasspassiveclasses", "atlasclasspassives", "stats", "atlaspassiveskillsubtrees",
          "endgamemapcontentvisualidentity")
TRANSLATED = ("atlasclasspassiveclasses", "atlasclasspassives")
STATDESC = ("atlas_stat_descriptions", "map_stat_descriptions", "endgame_map_stat_descriptions",
            "stat_descriptions")
LANGS = {"pt": "Portuguese", "en": None}

# Regra de escolha (poe2db.tw/Atlas_Masters, lido em 2026-12-07; [VERIFY] no jogo): "12 nodes of which 4 can be
# selected at the same time"; cada fileira de 3 é liberada por missões do mestre; a escolha muda a qualquer momento e
# os três mestres podem ter escolha salva, com troca rápida antes do mapa. Os dados têm 4 fileiras de 3, daí "uma por
# fileira".
MASTER_RULE = {
    "pontos": 4, "uma_por_fileira": True,
    "fonte": "poe2db.tw/Atlas_Masters (2026-12-07) e as fileiras do atlasclasspassives do cliente",
    "verificar": "[VERIFY] se é uma por fileira e se só um mestre vale por mapa",
}
MASTER_UNLOCK = {
    "Doryani": "Liberado ao limpar um Corruption Nexus [VERIFY]",
    "Hilda": "Liberada no acampamento da Hilda, a sudoeste do início do atlas; missão: derrotar as 4 Great Beasts [VERIFY]",
    "Jado": "Liberado ao completar um mapa de anomalia perto do início; missão: derrotar 4 Deadly Map Bosses [VERIFY]",
}


class GameDataError(RuntimeError):
    pass


def _spec() -> Path:
    root = pob_layer.pob_root().parent / "pob-layer-src"
    found = sorted(root.glob("*/src/Export/spec.lua"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not found:
        raise GameDataError("spec.lua do Export do PoB não encontrado: rode `python -m src.pob_layer data` uma vez")
    return found[0]


def _game() -> Path:
    game = pob_layer.find_game_dir()
    if not game:
        raise GameDataError("cliente do PoE 2 não encontrado (Steam Bundles2 ou Content.ggpk)")
    return game


def game_version(game: Path | None = None) -> str:
    """Data do índice do cliente; muda quando o jogo atualiza."""
    game = game or _game()
    idx = game / "Bundles2" / "_.index.bin" if game.is_dir() else game
    return str(int(idx.stat().st_mtime))


def extract(paths: list[str], dest: Path, game: Path | None = None) -> list[Path]:
    """Extrai arquivos do cliente (caminhos minúsculos do índice) para `dest`. Devolve os que existem depois."""
    bun = pob_layer.install_bun()
    dest.mkdir(parents=True, exist_ok=True)
    missing = [p for p in paths if not (dest / p).is_file()]
    if missing:
        subprocess.run([str(bun / "bun_extract_file.exe"), "extract-files", str(game or _game()), str(dest), *missing],
                       capture_output=True, timeout=600, check=False)
    return [dest / p for p in paths if (dest / p).is_file()]


# ---------- stat descriptions ----------

_DESC = re.compile(r"^description\b.*?$\n\s*(\d+)\s+([^\n]+)\n(.*?)(?=^description\b|\Z)", re.S | re.M)
_VARIANT = re.compile(r'^\s*((?:[^"\s]+\s+)+)"([^"]*)"\s*(.*)$')


def _parse_block(body: str) -> dict[str | None, list[tuple[list[str], str, str]]]:
    """{idioma: [(condições, texto, handlers)]}; idioma None = inglês."""
    out: dict[str | None, list] = {}
    lang = None
    for line in body.splitlines():
        s = line.strip()
        m = re.match(r'lang\s+"([^"]+)"', s)
        if m:
            lang = m.group(1)
            continue
        v = _VARIANT.match(line)
        if v and '"' in line:
            out.setdefault(lang, []).append((v.group(1).split(), v.group(2), v.group(3)))
    return out


def parse_csd(text: str) -> dict[str, dict]:
    """stat id -> {stats: [ids do bloco], langs: {...}}; cada stat do bloco aponta para o mesmo bloco."""
    out: dict[str, dict] = {}
    for m in _DESC.finditer(text):
        ids = m.group(2).split()[: int(m.group(1))]
        block = {"stats": ids, "langs": _parse_block(m.group(3))}
        for i in ids:
            out.setdefault(i, block)
    return out


def _match(cond: str, v: int) -> bool:
    if cond in ("#", ""):
        return True
    if cond.startswith("!"):
        return v != int(cond[1:])
    if "|" in cond:
        lo, hi = cond.split("|")
        return (lo == "#" or v >= int(lo)) and (hi == "#" or v <= int(hi))
    return v == int(cond)


def _apply(handlers: str, vals: list[float]) -> list[float]:
    vals = list(vals)
    parts = handlers.split()
    for i, h in enumerate(parts):
        if i + 1 >= len(parts) or not parts[i + 1].isdigit():
            continue
        k = int(parts[i + 1]) - 1
        if not 0 <= k < len(vals):
            continue
        if h == "negate":
            vals[k] = -vals[k]
        elif h == "divide_by_one_hundred":
            vals[k] = vals[k] / 100
        elif h in ("milliseconds_to_seconds", "milliseconds_to_seconds_0dp", "milliseconds_to_seconds_2dp"):
            vals[k] = vals[k] / 1000
        elif h == "per_minute_to_per_second":
            vals[k] = vals[k] / 60
        elif h == "divide_by_ten_0dp":
            vals[k] = vals[k] / 10
    return vals


def _fmt(v: float, spec: str) -> str:
    if float(v).is_integer():
        v = int(v)
    if spec and "+" in spec:
        return f"{v:+}"
    return str(v)


def clean_markup(text: str) -> str:
    text = re.sub(r"\[([^\]|]+)\|+([^\]]+)\]", r"\2", text)  # o jogo tem um "[Rarity||raros]"
    text = re.sub(r"\[([^\]]+)\]", r"\1", text)
    text = text.replace("ㅤ", "").replace("''", '"')  # caractere de preenchimento; aspas dobradas do csd
    return text.replace("\\n", "\n").strip()


def describe(stats: dict[str, int], descs: dict[str, dict], lang: str | None = "Portuguese") -> list[str]:
    """Linhas de texto para {stat: valor}, como o jogo mostra. Stat sem descrição volta como o id cru."""
    lines, done = [], set()
    for sid in stats:
        if sid in done:
            continue
        block = descs.get(sid)
        if not block:
            lines.append(f"{sid} = {stats[sid]}")
            done.add(sid)
            continue
        done.update(block["stats"])
        vals = [stats.get(s, 0) for s in block["stats"]]
        variants = block["langs"].get(lang) or block["langs"].get(None) or []
        for conds, text, handlers in variants:
            if all(_match(c, v) for c, v in zip(conds, vals)):
                shown = _apply(handlers, vals)
                text = re.sub(r"\{(\d*)(?::([^}]*))?\}",
                              lambda m: _fmt(shown[int(m.group(1) or 0)], m.group(2) or ""), text)
                lines.append(clean_markup(text))
                break
    return lines


# ---------- arte ----------

def art_key(game_path: str) -> str:
    """'Art/2DArt/UIImages/InGame/AtlasScreen/X' -> 'x' (nome curto do PNG no cache)."""
    return re.sub(r"[^a-z0-9]+", "-", Path(game_path).stem.lower()).strip("-")


def dds_path(game_path: str) -> str:
    """Caminho do .dds no índice do cliente. UI images moram em art/textures/interface/2d/."""
    p = game_path.lower().replace("\\", "/")
    if not p.endswith(".dds"):
        p += ".dds"
    if p.startswith("art/2dart/uiimages/"):
        p = "art/textures/interface/2d/" + p[len("art/"):]
    return p


def build_art(paths: list[str], game: Path | None = None) -> dict[str, str]:
    """Converte os .dds pedidos para PNG; devolve {caminho do jogo: chave do PNG} só dos que deram certo."""
    from PIL import Image
    ART_DIR.mkdir(parents=True, exist_ok=True)
    raw = GAME_DIR / "raw"
    todo = {p: dds_path(p) for p in paths if p and not (ART_DIR / f"{art_key(p)}.png").is_file()}
    if todo:
        extract(sorted(set(todo.values())), raw, game)
    out = {}
    for p in paths:
        if not p:
            continue
        key = art_key(p)
        png = ART_DIR / f"{key}.png"
        if not png.is_file():
            src = raw / dds_path(p)
            if not src.is_file():
                continue
            try:
                Image.open(src).save(png)
            except Exception:  # formato que o Pillow não lê: fica sem imagem
                continue
        out[p] = key
    return out


def art_file(key: str) -> Path | None:
    if not re.fullmatch(r"[a-z0-9-]+", key or ""):
        return None
    f = ART_DIR / f"{key}.png"
    return f if f.is_file() else None


# ---------- atlas ----------

def _tables(game: Path) -> tuple[dict, dict]:
    raw = GAME_DIR / "raw"
    want = [f"data/balance/{t}.datc64" for t in TABLES]
    want += [f"data/balance/portuguese/{t}.datc64" for t in TRANSLATED]
    want += [f"data/statdescriptions/{s}.csd" for s in STATDESC]
    extract(want, raw, game)
    spec = _spec()
    tabs = {}
    for t in TABLES:
        tabs[t] = datc64.read(raw / f"data/balance/{t}.datc64", t, spec)
    pt = {}
    for t in TRANSLATED:
        f = raw / f"data/balance/portuguese/{t}.datc64"
        if f.is_file():
            pt[t] = datc64.read(f, t, spec)
    return tabs, pt


def _descs(game: Path) -> dict[str, dict]:
    raw = GAME_DIR / "raw"
    out: dict[str, dict] = {}
    for s in STATDESC:  # o primeiro que descreve um stat vence (atlas antes do geral)
        f = raw / f"data/statdescriptions/{s}.csd"
        if f.is_file():
            for k, v in parse_csd(f.read_bytes().decode("utf-16", errors="replace")).items():
                out.setdefault(k, v)
    return out


def build(game: Path | None = None, art: bool = True) -> dict:
    """Lê o cliente e grava `data/cache/farm/game/atlas.json`."""
    game = game or _game()
    tabs, pt = _tables(game)
    descs = _descs(game)
    stats = tabs["stats"]
    classes = tabs["atlasclasspassiveclasses"].rows()
    pt_classes = pt["atlasclasspassiveclasses"].rows() if "atlasclasspassiveclasses" in pt else []
    passives = tabs["atlasclasspassives"].rows()
    pt_passives = {r["Id"]: r for r in pt["atlasclasspassives"].rows()} if "atlasclasspassives" in pt else {}

    masters = []
    for idx, c in enumerate(classes):
        if c["Id"] in ("None", ""):
            continue
        cpt = pt_classes[idx] if idx < len(pt_classes) else {}
        nodes = []
        for r in passives:
            if r["Class"] != idx:
                continue
            sv = {stats.row(s)["Id"]: v for s, v in zip(r["Stats"], r["StatValues"])}
            rp = pt_passives.get(r["Id"], {})
            nodes.append({
                "id": r["Id"], "fileira": r.get("_90"), "nome": r["Name"], "nome_pt": rp.get("Name") or r["Name"],
                "flavour": r["FlavourText"].replace("\r", ""),
                "flavour_pt": (rp.get("FlavourText") or r["FlavourText"]).replace("\r", ""),
                "stats": sv, "texto": describe(sv, descs, None), "texto_pt": describe(sv, descs, "Portuguese"),
                "icone": r["KeystoneArt"], "icone_ativo": r["KeystoneArtActive"],
            })
        nodes.sort(key=lambda n: (n["fileira"] or 0, int(re.sub(r"\D", "", n["id"]) or 0)))
        masters.append({
            "id": c["Id"], "titulo": c["Description"], "titulo_pt": cpt.get("Description") or c["Description"],
            "retrato": c["MasterNormal"], "aba": c["TabActive"], "aba_inativa": c["TabInactive"],
            "libera": MASTER_UNLOCK.get(c["Id"], ""), "passivas": nodes,
        })
    subtrees = [{"id": r["Id"], "icone": r["UI_Image"], "fundo": r["UI_Background"]}
                for r in tabs["atlaspassiveskillsubtrees"].rows()]
    icons = {}
    vi = tabs["endgamemapcontentvisualidentity"]
    for i in range(vi.count):
        try:
            r = vi.row(i)
        except Exception:
            continue
        if r.get("Id") and r.get("AtlasIcon"):
            icons[r["Id"]] = r["AtlasIcon"]
    data = {"format": FORMAT, "versao_jogo": game_version(game), "regra_mestres": MASTER_RULE,
            "mestres": masters, "subarvores": subtrees, "icones_conteudo": icons, "arte": {}}
    if art:
        paths = []
        for m in masters:
            paths += [m["retrato"], m["aba"], m["aba_inativa"]]
            for n in m["passivas"]:
                paths += [n["icone"], n["icone_ativo"]]
        for s in subtrees:
            paths += [s["icone"], s["fundo"]]
        paths += list(icons.values())
        data["arte"] = build_art(paths, game)
    GAME_DIR.mkdir(parents=True, exist_ok=True)
    (GAME_DIR / "atlas.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    return data


def atlas(refresh: bool = False) -> dict:
    """Atlas do cache; refaz quando o jogo atualizou ou com refresh."""
    f = GAME_DIR / "atlas.json"
    if not refresh and f.is_file():
        data = json.loads(f.read_text(encoding="utf-8"))
        try:
            current = game_version()
        except GameDataError:
            return data
        if data.get("format") == FORMAT and data.get("versao_jogo") == current:
            return data
    return build()


def main(argv=None) -> int:
    import argparse
    ap = argparse.ArgumentParser(description="Dados e arte do atlas do cliente do PoE 2")
    ap.add_argument("--refazer", action="store_true")
    a = ap.parse_args(argv)
    d = atlas(refresh=a.refazer)
    for m in d["mestres"]:
        print(f"{m['titulo_pt']} ({len(m['passivas'])} passivas)")
        for n in m["passivas"]:
            print(f"  [{n['fileira']}] {n['nome_pt']}: {' / '.join(n['texto_pt'])}")
    print(f"arte: {len(d['arte'])} imagens em {ART_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
