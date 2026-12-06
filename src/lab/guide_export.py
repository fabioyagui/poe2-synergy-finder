"""Guia da aba Guia do painel a partir de uma build por etapas do Finder.

`python -m src.lab.guide_export builds-teste/<pasta> [--slug s] [--name n] [--author a] [--url u]` lê os
`L<nível>.xml` da pasta (o que `lab stages` gera), monta um guia no formato de `overlay/renderer/data/guides.js`
(o mesmo dos guias do Mobalytics: uma variante por ato com gems e supports, árvore, gear e regex da loja) em
`overlay/tools/guia/<slug>.guia.json` e roda `overlay/tools/guia.py`, que o junta ao guides.js. Os ícones vêm do
mesmo CDN que os guias do site usam (`tree_view.ICON_PREFIX`): nós pela arte do `tree.json`, gems pelo
`icon_dds_file` e bases pelo `visual_identity` do RePoE (`src/assets.py`), sem a pasta `4k`; o que faltar o
`guia.py` completa pelos nomes dos outros guias. Passos e "como jogar" por ato vêm, como nos outros guias, de
`overlay/tools/guia/<slug>.passos.json`.

Variante do ato = a etapa de nível mais próximo do fim do ato (`ACT_END`: inícios de ato de
`stages.RESIST_PENALTY`; o interlúdio vai até o nível de mapas − 1); empate fica com a etapa de nível menor; uma
etapa de respec no mesmo nível vale no lugar da etapa de nível (é o estado depois do respec).
"""
from __future__ import annotations

import argparse
import json
import re
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

from src import assets
from src.lab import stages, tree_view

PROJECT = Path(__file__).resolve().parents[2]
GUIA_DIR = PROJECT / "overlay" / "tools" / "guia"
STAGE_RE = re.compile(r"^L(\d+)(?: respec - (.+))?\.xml$")
GEAR_ORDER = ("Weapon 1", "Weapon 2", "Body Armour", "Helmet", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Belt")
DEFAULT_AUTHOR = "Finder (lab)"


def act_ends(penalty=stages.RESIST_PENALTY, maps_level=stages.MAPS_LEVEL) -> dict[int, int]:
    """Fim de cada ato (1–4) e do interlúdio (5) pelos inícios de ato da tabela de penalidade de resistência."""
    starts = [lvl for lvl, _ in penalty if 1 < lvl < maps_level]
    ends = {}
    for act, start in enumerate(starts[:4], 1):   # A2, A3, A4 e o 1º interlúdio começam; o ato anterior acaba antes
        ends[act] = start - 1
    for act in range(len(ends) + 1, 5):
        ends[act] = maps_level - 1
    ends[5] = maps_level - 1
    return ends


ACT_END = act_ends()


def stage_files(folder: Path) -> list[dict]:
    """Etapas da pasta, uma por nível: `L<nível>.xml` ou, no mesmo nível, a `L<nível> respec - <motivo>.xml`."""
    found = []
    for p in sorted(Path(folder).glob("L*.xml")):
        m = STAGE_RE.match(p.name)
        if m:
            found.append({"level": int(m.group(1)), "respec": m.group(2), "path": p})
    found.sort(key=lambda s: (s["level"], 1 if s["respec"] else 0))
    by_level = {s["level"]: s for s in found}
    return [by_level[k] for k in sorted(by_level)]


def stage_for_act(files: list[dict], act: int, ends: dict | None = None) -> dict | None:
    end = (ends or ACT_END).get(act)
    if not files or end is None:
        return None
    return min(files, key=lambda s: (abs(s["level"] - end), s["level"]))


def _lines(text: str | None) -> list[str]:
    return [ln.strip() for ln in (text or "").strip().splitlines()]


def item_base(text: str | None) -> str | None:
    """Base do item no texto do PoB: raro/unique na 3ª linha, mágico/normal na 2ª; sem o "(Weapon 1)" do lab."""
    lines = _lines(text)
    if len(lines) < 2:
        return None
    rarity = lines[0].split()[-1].upper() if lines[0] else ""
    base = lines[2] if rarity in ("RARE", "UNIQUE") and len(lines) > 2 else lines[1]
    return re.sub(r"\s*\([^)]*\)\s*$", "", base).strip() or None


def gear_of(root) -> list[str]:
    """Bases equipadas, na ordem dos slots que importam (flasks e charms de fora), sem repetir."""
    items = root.find("Items")
    if items is None:
        return []
    texts = {i.get("id"): i.text or "" for i in items.findall("Item")}
    itemset = items.find("ItemSet")
    slots = {s.get("name"): s.get("itemId") for s in (itemset.findall("Slot") if itemset is not None else [])}
    out, seen = [], set()
    for slot in GEAR_ORDER:
        iid = slots.get(slot)
        if not iid or iid == "0":
            continue
        base = item_base(texts.get(iid))
        if base and base not in seen:
            seen.add(base)
            out.append(base)
    return out


def gems_of(root) -> list[dict]:
    """Grupos de gems da etapa (os concedidos por item ou nó ficam de fora): skill ativa, supports, nível, conjunto."""
    out = []
    skills = root.find("Skills")
    for sk in (skills.iter("Skill") if skills is not None else []):
        if sk.get("source") or sk.get("enabled") == "false":
            continue
        gems = [g for g in sk.findall("Gem") if g.get("enabled") != "false" and (g.get("nameSpec") or "").strip()]
        if not gems:
            continue
        row = {"n": gems[0].get("nameSpec").strip(), "sup": [g.get("nameSpec").strip() for g in gems[1:]]}
        try:
            lv = int(gems[0].get("level") or 0)
        except ValueError:
            lv = 0
        if lv:
            row["lv"] = lv
        if "swap" in (sk.get("slot") or "").lower():
            row["set"] = 2
        out.append(row)
    return out


def tree_of(root, cls: str, tree: dict) -> dict:
    """Nós da etapa na ordem do XML (a ordem de alocação das etapas): ids da árvore principal, da ascendência,
    notáveis e keystones pelo nome (opção da classe nos nós trocáveis)."""
    spec = root.find("Tree")
    spec = spec.find("Spec") if spec is not None else None
    ids = [int(x) for x in ((spec.get("nodes") if spec is not None else "") or "").split(",") if x.strip().isdigit()]
    nodes = tree.get("nodes") or {}
    main, asc_ids, order, keys, asc_names, icons = [], [], [], [], [], {}
    for i in ids:
        n = nodes.get(str(i)) or {}
        kind = tree_view.kind_of(n) if n else "small"
        if kind in ("start", "asc_start"):
            continue
        name = n.get("name") or ""
        opt = (n.get("options") or {}).get(cls) if isinstance(n.get("options"), dict) else None
        if opt and opt.get("name"):
            name = opt["name"]
        icon = tree_view.icon_url((opt or {}).get("icon") or n.get("icon"))
        if name and icon and (kind in ("notable", "keystone") or n.get("ascendancyName")):
            icons[name] = icon
        if n.get("ascendancyName"):
            asc_ids.append(i)
            if name:
                asc_names.append(name)
            continue
        main.append(i)
        if kind in ("notable", "keystone"):
            order.append(name)
        if kind == "keystone":
            keys.append(name)
    return {"pts": len(main), "ord": order, "ids": main, "ascIds": asc_ids, "key": keys, "asc": asc_names,
            "ascPts": len(asc_ids), "_icons": icons}


def mobalytics_icon(dds: str | None) -> str | None:
    """URL da arte no CDN do Mobalytics a partir do .dds do jogo (a pasta 4k do RePoE não existe lá)."""
    p = str(dds or "").replace("\\", "/").lstrip("/")
    if not p.startswith("Art/") or not p.lower().endswith(".dds"):
        return None
    return tree_view.ICON_PREFIX + p[:-4].replace("/4k/", "/") + ".webp"


def portrait(cls: str, asc: str) -> dict:
    """Retratos da classe e da ascendência no CDN do Mobalytics, pelo nome em minúsculas com hífens."""
    out = {}
    if cls:
        out["cls"] = tree_view.ICON_PREFIX + "classes/icon/" + re.sub(r"[^a-z0-9]+", "-", cls.lower()).strip("-") + ".jpg"
    if asc:
        out["asc"] = tree_view.ICON_PREFIX + "ascendancies/icon/poe-2-" + re.sub(r"[^a-z0-9]+", "-", asc.lower()).strip("-") + ".jpg"
    return out


def icons_for(variants: list[dict], node_icons: dict, gem_dds: dict | None = None,
              item_dds: dict | None = None) -> dict:
    """Ícone por nome para o que o guia cita: gems e supports (RePoE skill_gems), bases (RePoE base_items),
    notáveis e nós de ascendência (arte do tree.json, já em URL). Sem dado, o nome fica de fora e o painel
    mostra as iniciais."""
    if gem_dds is None:
        gem_dds = {r["name"]: r["dds"] for r in assets._gem_index(assets.skill_gems()).values()}
    if item_dds is None:
        item_dds = {r["name"]: r["dds"] for r in assets._index(assets.base_items()).values()}
    out = {}
    for v in variants:
        for x in v.get("gems") or []:
            for n in [x["n"]] + list(x.get("sup") or []):
                u = mobalytics_icon(gem_dds.get(n))
                if u:
                    out[n] = u
        for n in v.get("gear") or []:
            u = mobalytics_icon(item_dds.get(n))
            if u:
                out[n] = u
        for n in list(v["tree"].get("ord") or []) + list(v["tree"].get("asc") or []):
            if node_icons.get(n):
                out[n] = node_icons[n]
    return out


def regex_of(root) -> str | None:
    """Regex da loja que `stages` escreve nas Notes ("L15: regex ...:" e a regex na linha de baixo)."""
    notes = root.find("Notes")
    lines = [ln for ln in _lines(notes.text if notes is not None else "") if ln]
    if len(lines) >= 2 and re.match(r"^L\d+", lines[0]):
        return lines[-1]
    return None


def guide_from_folder(folder, slug: str, name: str | None = None, author: str = DEFAULT_AUTHOR, url: str = "",
                      updated: str | None = None, tree: dict | None = None, gem_dds: dict | None = None,
                      item_dds: dict | None = None) -> dict:
    folder = Path(folder)
    files = stage_files(folder)
    if not files:
        raise ValueError(f"nenhuma etapa L<nível>.xml em {folder}")
    if tree is None:
        from src.lab import usage
        tree = usage._tree("")
    variants, cls, asc = [], "", ""
    for act in sorted(ACT_END):
        s = stage_for_act(files, act)
        root = ET.fromstring(s["path"].read_text(encoding="utf-8"))
        b = root.find("Build")
        if b is not None:
            cls, asc = b.get("className") or cls, b.get("ascendClassName") or asc
        title = (f"Ato {act}" if act < 5 else "Interlúdio") + f" · etapa L{s['level']}" + (" (respec)" if s["respec"] else "")
        variants.append({"title": title, "act": act, "etapa": s["level"], "gems": gems_of(root), "req": {},
                         "tree": tree_of(root, cls, tree), "gear": gear_of(root), "regex": regex_of(root)})
    node_icons = {}
    for v in variants:
        node_icons.update(v["tree"].pop("_icons"))
    for i in range(1, len(variants)):   # ato sem regex própria: vale a do ato anterior (como nos guias do site)
        if not variants[i]["regex"] and variants[i - 1]["regex"]:
            variants[i]["regex"] = variants[i - 1]["regex"]
    if not updated:
        updated = date.fromtimestamp(max(f["path"].stat().st_mtime for f in files)).isoformat()
    try:
        pasta = str(folder.resolve().relative_to(PROJECT)).replace("\\", "/")
    except ValueError:
        pasta = str(folder)
    return {"name": name or folder.name, "author": author, "url": url, "updated": updated, "cls": cls, "asc": asc,
            "variants": variants, "picks": [], "img": portrait(cls, asc),
            "icons": icons_for(variants, node_icons, gem_dds, item_dds),
            "fonte": {"tipo": "etapas", "pasta": pasta, "etapas": [f["level"] for f in files]}}


def write_guide(folder, slug: str, **kw) -> Path:
    guide = guide_from_folder(folder, slug, **kw)
    GUIA_DIR.mkdir(parents=True, exist_ok=True)
    path = GUIA_DIR / f"{slug}.guia.json"
    path.write_text(json.dumps(guide, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return path


def resolve_folder(raw: str) -> Path:
    p = Path(raw)
    for cand in ([p] if p.is_absolute() else [PROJECT / p, PROJECT / "builds-teste" / p]):
        if cand.is_dir():
            return cand
    raise SystemExit(f"pasta não encontrada: {raw}")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Guia do painel a partir de uma pasta de etapas do Finder.")
    ap.add_argument("pasta", help="pasta com L<nível>.xml (absoluta, relativa ao projeto ou a builds-teste/)")
    ap.add_argument("--slug", help="id do guia em guides.js (padrão: nome da pasta)")
    ap.add_argument("--name", help="título mostrado no painel (padrão: nome da pasta)")
    ap.add_argument("--author", default=DEFAULT_AUTHOR)
    ap.add_argument("--url", default="")
    ap.add_argument("--sem-guides", action="store_true", help="só escreve o .guia.json, sem rodar tools/guia.py")
    a = ap.parse_args(argv)
    folder = resolve_folder(a.pasta)
    slug = a.slug or folder.name
    path = write_guide(folder, slug, name=a.name, author=a.author, url=a.url)
    print("guia:", path)
    if not a.sem_guides:
        from src.lab import guide_import
        print(guide_import.regenerate_guides())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
