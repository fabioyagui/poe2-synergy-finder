"""Arquivos `.build` do Build Planner do jogo a partir de uma build por etapas do Finder.

O Passive Skills do PoE 2 tem um Build Planner que lê `Documents/My Games/Path of Exile 2/BuildPlanner/*.build` (o que o
Mobalytics exporta por ato). Formato lido dos arquivos do Raxx e do Scorps em 2026-12-06 (JSON):

    {"author", "link", "name", "ascendancy": "Warrior3",
     "passives": [{"id": "melee2"}, ...],                      # id de texto do nó, na ordem do caminho; sem o nó raiz da
                                                               # classe; a ascendência entra com o seu nó inicial
     "skills": [{"id": "Metadata/Items/Gem/SkillGemShieldWall", "level_interval": [22, 100],
                 "support_skills": [{"id": "Metadata/Items/Gems/SupportGemHeavySwing"}]}],
     "inventory_slots": [{"inventory_id": "Weapon1", "additional_text": "Slim Mace\\n1. Adds 6 to 11 Physical Damage",
                          "level_interval": [10, 100], "slot_x": 0, "slot_y": 0}]}

`python -m src.lab.game_build <pasta> --name "..." [--author] [--link] [--dest]` escreve um arquivo por ato (a mesma
etapa por ato de `guide_export`: a mais próxima do fim do ato), `Act N - <name>.build`, na pasta do jogo. Os ids de texto
vêm do RePoE (`passive_skill_trees/Default.min.json`, chave = id numérico do PoB), os ids das gems do `skill_gems`
(`src/assets.py`), a ascendência de `ascendancies.min.json`. O caminho dos nós sai em largura a partir da raiz da classe
pela árvore do PoB (o jogo lê o arquivo em ordem). O que o jogo faz com cada campo não está documentado pela GGG:
`level_interval` e `slot_x` seguem o padrão dos arquivos do Mobalytics [VERIFY no jogo].
"""
from __future__ import annotations

import argparse
import json
import re
import xml.etree.ElementTree as ET
from collections import deque
from pathlib import Path

from src import assets
from src.lab import data, guide_export, stages

SLOTS = {"Weapon 1": ("Weapon1", 0), "Weapon 2": ("Offhand1", 0), "Weapon 1 Swap": ("Weapon2", 0),
         "Weapon 2 Swap": ("Offhand2", 0), "Helmet": ("Helm1", 0), "Body Armour": ("BodyArmour1", 0),
         "Gloves": ("Gloves1", 0), "Boots": ("Boots1", 0), "Amulet": ("Amulet1", 0), "Belt": ("Belt1", 0),
         "Ring 1": ("Ring1", 0), "Ring 2": ("Ring2", 0), "Flask 1": ("Flask1", 0), "Flask 2": ("Flask1", 1),
         "Charm 1": ("Charm1", 0), "Charm 2": ("Charm1", 1), "Charm 3": ("Charm1", 2)}
HEADER_RE = re.compile(r"^(Rarity|Quality|Armour|Evasion|Energy Shield|Item Level|LevelReq|Implicits|Sockets|Rune|"
                       r"Unique ID|League|Source|Prefix|Suffix|Crafted|Selected Variant|Variant|Has Alt Variant|"
                       r"Radius|Limited to|Requires|Shaper Item|Elder Item|Corrupted|Mirrored|Talisman Tier|Block|"
                       r"Spirit|Ward|Charges|Quiver|Catalyst|Implicit)[: ]", re.I)


def game_dir() -> Path:
    """Pasta BuildPlanner do jogo (Documents pode estar no OneDrive)."""
    home = Path.home()
    cands = [home / "OneDrive" / "Documents" / "My Games" / "Path of Exile 2" / "BuildPlanner",
             home / "Documents" / "My Games" / "Path of Exile 2" / "BuildPlanner"]
    for c in cands:
        if c.parent.is_dir():
            return c
    return cands[-1]


def repoe_tree() -> dict:
    """`passives` do RePoE: id numérico (texto) -> nó com `id` de texto, mais `roots`."""
    for p in assets._snapshot_candidates("passive_skill_trees/Default.min.json"):
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
    raise FileNotFoundError("RePoE passive_skill_trees/Default.min.json não está em data/raw/snapshots")


def ascendancy_keys() -> dict:
    """Nome da ascendência -> chave do jogo (Smith of Kitava -> Warrior3)."""
    for p in assets._snapshot_candidates("ascendancies.min.json"):
        try:
            a = json.loads(p.read_text(encoding="utf-8"))
            return {v.get("name"): k for k, v in a.items() if isinstance(v, dict) and v.get("name")}
        except (OSError, ValueError):
            continue
    return {}


def _adjacency(tree: dict) -> dict:
    adj: dict[int, set] = {}
    for k, n in (tree.get("nodes") or {}).items():
        if not str(k).isdigit():
            continue
        i = int(k)
        adj.setdefault(i, set())
        for c in n.get("connections") or []:
            j = c.get("id") if isinstance(c, dict) else c
            if isinstance(j, int):
                adj[i].add(j)
                adj.setdefault(j, set()).add(i)
    return adj


def ordered_path(ids: list[int], tree: dict, roots: set) -> list[int]:
    """Nós alocados em largura a partir da raiz da classe (a que está entre eles), sem as raízes; o que não liga à
    raiz vai ao fim na ordem de entrada."""
    alloc = set(ids)
    adj = _adjacency(tree)
    start = [i for i in ids if i in roots]
    seen, out = set(start), []
    q = deque(start)
    while q:
        i = q.popleft()
        for j in sorted(adj.get(i, ())):
            if j in alloc and j not in seen:
                seen.add(j)
                out.append(j)
                q.append(j)
    out += [i for i in ids if i not in seen and i not in roots]
    return out


def passives_of(root, tree: dict, repoe: dict) -> list[dict]:
    spec = root.find("Tree")
    spec = spec.find("Spec") if spec is not None else None
    ids = [int(x) for x in ((spec.get("nodes") if spec is not None else "") or "").split(",") if x.strip().isdigit()]
    P = repoe.get("passives") or {}
    roots = set(int(r) for r in repoe.get("roots") or [])
    nodes = tree.get("nodes") or {}
    main = [i for i in ids if not nodes.get(str(i), {}).get("ascendancyName")]
    asc = [i for i in ids if nodes.get(str(i), {}).get("ascendancyName")]
    asc.sort(key=lambda i: 0 if nodes.get(str(i), {}).get("isAscendancyStart") else 1)
    if len(asc) == 1 and nodes.get(str(asc[0]), {}).get("isAscendancyStart"):
        asc = []   # o PoB põe o nó inicial da ascendência mesmo antes da ascensão; o jogo não o lista sozinho
    out = []
    for i in ordered_path(main, tree, roots) + asc:
        sid = (P.get(str(i)) or {}).get("id")
        if sid:
            out.append({"id": sid})
    return out


def _gem_ids() -> dict:
    return {r["name"]: r["metadata_id"] for r in assets._gem_index(assets.skill_gems()).values()}


def gem_unlock(name: str) -> int | None:
    info = data.gem_info(name)
    if not info:
        return None
    return stages.unlock_level(info.get("levels"), info.get("tier"))


def skills_of(root, gem_ids: dict, unlock=gem_unlock) -> list[dict]:
    out = []
    for g in guide_export.gems_of(root):
        gid = gem_ids.get(g["n"])
        if not gid:
            continue
        row: dict = {"id": gid}
        lv = unlock(g["n"]) if unlock else None
        if lv and lv > 1:
            row["level_interval"] = [int(lv), 100]
        sups = [{"id": gem_ids[s]} for s in g.get("sup") or [] if s in gem_ids]
        if sups:
            row["support_skills"] = sups
        out.append(row)
    return out


def item_fields(text: str | None) -> dict | None:
    """Base, nível exigido e linhas de mod (implícitos e explícitos) do texto de item do PoB."""
    lines = [ln.strip() for ln in (text or "").strip().splitlines() if ln.strip()]
    if len(lines) < 2:
        return None
    base = guide_export.item_base(text)
    rarity = lines[0].split()[-1].upper() if lines[0] else ""
    body = lines[3:] if rarity in ("RARE", "UNIQUE") and len(lines) > 2 else lines[2:]
    req = 1
    mods = []
    for ln in body:
        m = re.match(r"^LevelReq:\s*(\d+)", ln, re.I)
        if m:
            req = int(m.group(1))
            continue
        if HEADER_RE.match(ln):
            continue
        mods.append(re.sub(r"\{[^}]*\}", "", ln).strip())
    return {"base": base, "req": req, "mods": [m for m in mods if m]}


def inventory_of(root) -> list[dict]:
    items = root.find("Items")
    if items is None:
        return []
    texts = {i.get("id"): i.text or "" for i in items.findall("Item")}
    itemset = items.find("ItemSet")
    out = []
    for s in (itemset.findall("Slot") if itemset is not None else []):
        name, iid = s.get("name"), s.get("itemId")
        if name not in SLOTS or not iid or iid == "0" or iid not in texts:
            continue
        f = item_fields(texts[iid])
        if not f or not f["base"]:
            continue
        inv, x = SLOTS[name]
        text = f["base"] + "".join(f"\n{k}. {m}" for k, m in enumerate(f["mods"], 1))
        out.append({"additional_text": text, "inventory_id": inv, "level_interval": [max(1, f["req"]), 100],
                    "slot_x": x, "slot_y": 0})
    return out


def act_title(act: int, name: str) -> str:
    return (f"Act {act}" if act < 5 else "Interlude") + f" - {name}"


def build_files(folder, name: str, author: str = guide_export.DEFAULT_AUTHOR, link: str = "", tree: dict | None = None,
                repoe: dict | None = None, gem_ids: dict | None = None, asc_keys: dict | None = None,
                unlock=gem_unlock) -> list[dict]:
    """Um dicionário `.build` por ato, pela etapa mais próxima do fim do ato."""
    folder = Path(folder)
    files = guide_export.stage_files(folder)
    if not files:
        raise ValueError(f"nenhuma etapa L<nível>.xml em {folder}")
    if tree is None:
        from src.lab import usage
        tree = usage._tree("")
    repoe = repoe if repoe is not None else repoe_tree()
    gem_ids = gem_ids if gem_ids is not None else _gem_ids()
    asc_keys = asc_keys if asc_keys is not None else ascendancy_keys()
    out = []
    for act in sorted(guide_export.ACT_END):
        s = guide_export.stage_for_act(files, act)
        root = ET.fromstring(s["path"].read_text(encoding="utf-8"))
        b = root.find("Build")
        asc = (b.get("ascendClassName") if b is not None else "") or ""
        out.append({"author": author, "link": link, "name": act_title(act, name), "ascendancy": asc_keys.get(asc, ""),
                    "passives": passives_of(root, tree, repoe), "skills": skills_of(root, gem_ids, unlock),
                    "inventory_slots": inventory_of(root), "etapa": s["level"]})
    return out


def write_files(folder, name: str, dest: Path | None = None, **kw) -> list[Path]:
    dest = Path(dest) if dest else game_dir()
    dest.mkdir(parents=True, exist_ok=True)
    paths = []
    for d in build_files(folder, name, **kw):
        d = dict(d)
        d.pop("etapa", None)
        safe = re.sub(r'[<>:"/\\|?*]+', "-", d["name"]).strip()
        p = dest / f"{safe}.build"
        p.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
        paths.append(p)
    return paths


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Arquivos .build do Build Planner do jogo a partir de uma pasta de etapas.")
    ap.add_argument("pasta", help="pasta com L<nível>.xml (absoluta, relativa ao projeto ou a builds-teste/)")
    ap.add_argument("--name", required=True, help="nome que aparece no jogo depois de 'Act N - '")
    ap.add_argument("--author", default=guide_export.DEFAULT_AUTHOR)
    ap.add_argument("--link", default="")
    ap.add_argument("--dest", help="pasta de saída (padrão: BuildPlanner do jogo)")
    a = ap.parse_args(argv)
    folder = guide_export.resolve_folder(a.pasta)
    for p in write_files(folder, a.name, dest=a.dest, author=a.author, link=a.link):
        print("escrito:", p)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
