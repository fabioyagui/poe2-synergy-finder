"""Índices enxutos para a interface. Uso: python build_index.py <gamedata/versão> <ui/data/index>

- skills.json: uma linha por gem (nome, tipo, tags, cor, nível máximo, partes), para a busca do editor de skills.
  O skills.json do motor tem 8,8 MB; a página só o baixa quando a build tem skills, e nunca para listar nomes.
- tree.json: posição, tipo, texto e ligações dos nós da árvore, a partir do TreeData/1_0/tree.json do PoB
  (caminho em ../../data/pob/engine_config.json, chave pob_src_path). A geometria de órbita e de arco é a de
  Classes/PassiveTree.lua (ProcessNode, BuildConnector), PoB, licença MIT.
"""
import json
import math
import pathlib
import sys

TREE_VERSION = "1_0"


def write(path, obj):
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8", newline="\n")
    return len(text.encode("utf-8"))


def skills_index(gamedata):
    src = json.loads((gamedata / "skills.json").read_text(encoding="utf-8"))
    skills, out, seen = src["skills"], [], set()
    for gem in src["gems"].values():
        name = gem.get("name")
        effect = skills.get(gem.get("granted_effect_id"))
        if not name or not effect or name in seen:
            continue  # nome repetido: o motor também fica com a primeira gem desse nome
        seen.add(name)
        support = bool(effect.get("support"))
        row = {
            "n": name,
            "e": effect["id"],
            "s": 1 if support else 0,
            "t": gem.get("gem_type") or "",
            "g": gem.get("tag_string") or "",
            "a": [gem.get("req_str") or 0, gem.get("req_dex") or 0, gem.get("req_int") or 0],
            "m": gem.get("natural_max_level") or 1,
        }
        if gem.get("tier") is not None:
            row["r"] = gem["tier"]
        if gem.get("weapon_requirements"):
            row["w"] = gem["weapon_requirements"]
        family = gem.get("gem_family") or (effect.get("gem_family") or [None])[0]
        if support and family:
            row["f"] = family
        if effect.get("is_lineage"):
            row["l"] = 1
        if not support:
            labels = [s.get("label") or "" for s in effect.get("stat_sets") or []]
            if len(labels) > 1:
                row["p"] = labels
            if effect.get("minion_list") is not None:
                row["mi"] = 1
        if effect.get("description"):
            row["d"] = effect["description"]
        out.append(row)
    out.sort(key=lambda r: r["n"])
    return {"source": src.get("source"), "gems": out}


def tree_index(gamedata, finder_root):
    cfg = json.loads((finder_root / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    tree_path = pathlib.Path(cfg["pob_src_path"]) / "TreeData" / TREE_VERSION / "tree.json"
    tree = json.loads(tree_path.read_text(encoding="utf-8"))
    passives = {p["id"]: p for p in json.loads((gamedata / "passives.json").read_text(encoding="utf-8"))}
    radii = tree["constants"]["orbitRadii"]
    angles = tree["constants"]["orbitAnglesByOrbit"]
    groups = tree["groups"]

    pos, nodes, asc_names = {}, [], []
    raw = {int(k): v for k, v in tree["nodes"].items() if k != "root"}
    starts, asc_starts = {}, {}
    for nid, n in raw.items():
        g = groups[n["group"] - 1] if isinstance(groups, list) else groups[str(n["group"])]
        angle = angles[n["orbit"]][n["orbitIndex"]]
        r = radii[n["orbit"]]
        x, y = g["x"] + math.sin(angle) * r, g["y"] - math.cos(angle) * r
        pos[nid] = (x, y, angle, n["group"], n["orbit"], g["x"], g["y"])
        p = passives.get(nid)
        if n.get("classesStart"):
            kind = "start"
            for c in n["classesStart"]:
                starts[c] = nid
        elif n.get("isAscendancyStart"):
            kind = "ascstart"
            asc_starts[n["ascendancyName"]] = nid
            for alt in (n.get("options") or {}) if isinstance(n.get("options"), dict) else []:
                asc_starts[alt] = nid
        elif n.get("isOnlyImage"):
            kind = "image"
        elif p:
            kind = p["kind"]
        else:
            kind = "small"
        row = {"i": nid, "x": round(x), "y": round(y), "k": kind, "n": n.get("name") or ""}
        if n.get("stats"):
            row["s"] = n["stats"]
        if n.get("ascendancyName"):
            if n["ascendancyName"] not in asc_names:
                asc_names.append(n["ascendancyName"])
            row["a"] = asc_names.index(n["ascendancyName"])
        opts = n.get("options")
        if kind == "attribute" and p:
            row["o"] = list((p.get("options") or {}).keys())
        elif isinstance(opts, dict) and opts:
            # nó que troca por classe ou ascendência (isSwitchable): nome e texto de cada troca
            row["alt"] = {k: {kk: v[kk] for kk in ("name", "stats") if kk in v} for k, v in opts.items()}
        if n.get("isFreeAllocate"):
            row["free"] = 1
        nodes.append(row)

    edges, links, seen = [], [], set()
    for nid, n in raw.items():
        for c in n.get("connections") or []:
            other = c["id"]
            if other == nid or other not in raw:
                continue
            key = (min(nid, other), max(nid, other))
            if key in seen:
                continue
            seen.add(key)
            a, b = raw[nid], raw[other]
            if a.get("isOnlyImage") or b.get("isOnlyImage"):
                continue
            links.append([nid, other])
            if a.get("ascendancyName") != b.get("ascendancyName") or a.get("classesStart") or b.get("classesStart"):
                continue  # ligado, mas o PoB não desenha a linha
            if a.get("isHideConnection") or b.get("isHideConnection"):
                continue
            x1, y1, ang1, g1, o1, gx, gy = pos[nid]
            x2, y2, ang2, g2, o2, _, _ = pos[other]
            orbit = c.get("orbit") or 0
            edge = [nid, other]
            if orbit != 0 and abs(orbit) < len(radii):
                r = radii[abs(orbit)]
                dx, dy = x2 - x1, y2 - y1
                dist = math.hypot(dx, dy)
                if 0 < dist < r * 2:
                    perp = math.sqrt(r * r - dist * dist / 4) * (1 if orbit > 0 else -1)
                    edge += [round(x1 + dx / 2 + perp * (dy / dist), 1), round(y1 + dy / 2 - perp * (dx / dist), 1), r]
            elif g1 == g2 and o1 == o2 and radii[o1] > 0:
                edge += [round(gx, 1), round(gy, 1), radii[o1]]
            edges.append(edge)

    return {
        "source": {"file": f"TreeData/{TREE_VERSION}/tree.json", "pob": pathlib.Path(cfg["pob_src_path"]).parent.name},
        "bounds": [round(tree["min_x"]), round(tree["min_y"]), round(tree["max_x"]), round(tree["max_y"])],
        "ascendancies": asc_names, "starts": starts, "asc_starts": asc_starts,
        "nodes": nodes, "edges": edges, "links": links,
    }


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    gamedata, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    sizes = {}
    if (gamedata / "skills.json").exists():
        sizes["skills.json"] = write(out / "skills.json", skills_index(gamedata))
    finder_root = pathlib.Path(__file__).resolve().parents[3]
    try:
        sizes["tree.json"] = write(out / "tree.json", tree_index(gamedata, finder_root))
    except (OSError, KeyError) as e:
        print(f"árvore: sem índice ({e}); a vista Árvore não aparece", file=sys.stderr)
    for name, size in sizes.items():
        print(f"indice {name}: {size} bytes")


if __name__ == "__main__":
    main()
