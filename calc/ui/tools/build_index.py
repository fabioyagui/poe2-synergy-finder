"""Índices enxutos para a interface. Uso: python build_index.py <gamedata/versão> <ui/data/index>

- skills.json: uma linha por gem (nome, tipo, tags, cor, nível máximo, partes), para a busca do editor de skills.
  O skills.json do motor tem 8,8 MB; a página só o baixa quando a build tem skills, e nunca para listar nomes.
- tree.json: posição, tipo, texto e ligações dos nós da árvore, a partir do TreeData/1_0/tree.json do PoB
  (caminho em ../../data/pob/engine_config.json, chave pob_src_path). A geometria de órbita e de arco é a de
  Classes/PassiveTree.lua (ProcessNode, BuildConnector), PoB, licença MIT.
- gear.json: bases, runas e uniques com a arte (tools/items/item_art.json) para a vista Equipamento. O texto dos
  uniques é o de Data/Uniques/*.lua do PoB na versão atual; os rolls ficam como faixa (o motor usa o meio).
"""
import json
import math
import pathlib
import re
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

    # As ascendências ficam fora da árvore no arquivo; aqui, como no jogo, vão para o círculo do centro.
    asc_at = {a["name"]: (a["background"]["x"], a["background"]["y"])
              for c in tree["classes"] for a in c["ascendancies"] if a.get("background")}
    icons, patterns, frames = {}, {}, []

    pos, nodes, asc_names = {}, [], []
    raw = {int(k): v for k, v in tree["nodes"].items() if k != "root"}
    starts, asc_starts = {}, {}
    for nid, n in raw.items():
        g = groups[n["group"] - 1] if isinstance(groups, list) else groups[str(n["group"])]
        angle = angles[n["orbit"]][n["orbitIndex"]]
        r = radii[n["orbit"]]
        ox, oy = asc_at.get(n.get("ascendancyName"), (0, 0))
        gx, gy = g["x"] - ox, g["y"] - oy
        x, y = gx + math.sin(angle) * r, gy - math.cos(angle) * r
        pos[nid] = (x, y, angle, n["group"], n["orbit"], gx, gy)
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
        if n.get("icon") and kind not in ("image", "start", "ascstart", "socket"):
            row["c"] = icons.setdefault(n["icon"], len(icons))
        own = n.get("nodeOverlay") or {}
        if "/" in own.get("alloc", ""):  # moldura própria: recompensa de missão, notable de anoint, socket da Voices
            states = [own.get("unalloc"), own.get("path"), own["alloc"]]
            if states not in frames:
                frames.append(states)
            row["f"] = frames.index(states)
        if n.get("isQuestReward"):
            row["q"] = 1
        if n.get("activeEffectImage"):
            row["e"] = patterns.setdefault(n["activeEffectImage"], len(patterns))
        if n.get("stats"):
            row["s"] = n["stats"]
        if n.get("ascendancyName"):
            if n["ascendancyName"] not in asc_names:
                asc_names.append(n["ascendancyName"])
            row["a"] = asc_names.index(n["ascendancyName"])
        opts = n.get("options")
        if kind == "attribute" and p:
            row["o"] = list((p.get("options") or {}).keys())
        elif n.get("isMultipleChoiceVariant") and isinstance(opts, list):
            # nó de escolha (Tattoos, Karui Lesson, Bannerlord...): effectId -> nome e texto, como em attribute_choices
            known = (p or {}).get("options") or {}
            row["v"] = {str(o["effectId"]): {"name": o.get("name") or row["n"], "stats": o.get("stats") or []}
                        for o in opts if str(o.get("effectId")) in known}
        elif isinstance(opts, dict) and opts:
            # nó que troca por classe ou ascendência (isSwitchable): nome e texto de cada troca
            row["alt"] = {k: {kk: v[kk] for kk in ("name", "stats", "icon") if kk in v} for k, v in opts.items()}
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
        "icons": list(icons), "patterns": list(patterns), "frames": frames,
        "nodes": nodes, "edges": edges, "links": links,
    }


def unique_text(raw):
    """Texto de Data/Uniques na versão atual: fica só a última `Version:`; a escolha de `Variant:` continua no texto."""
    lines = [x.strip() for x in raw.strip().splitlines() if x.strip()]
    versions = sum(x.startswith("Version: ") for x in lines)
    chosen = next((int(x.split(": ")[1]) for x in lines if re.fullmatch(r"Selected Version: \d+", x)), versions)
    groups = {g for x in lines for g in re.findall(r"\{group:([^}]*)\}", x)}
    out, implicits, at = [], None, 0
    for line in lines:
        if line.startswith(("Version: ", "Selected Version: ", "League: ", "Source: ", "Selected Variant Group: ")):
            continue
        if line.startswith("Implicits: "):
            implicits, at = int(line.split(": ")[1]), len(out)
            out.append(line)
            continue
        m = re.search(r"\{version:([^}]*)\}", line)
        keep = not m or str(chosen) in m[1].split(",")
        if implicits is not None and implicits > 0:  # a linha está entre as implícitas contadas no cabeçalho
            implicits -= 1
            if not keep:
                out[at] = f"Implicits: {int(out[at].split(': ')[1]) - 1}"
        if keep:
            line = re.sub(r"\{(version|tags):[^}]*\}", "", line)
            out.append(re.sub(r"\{group:[^}]*\}", "", line) if len(groups) == 1 else line)
    return "Rarity: UNIQUE\n" + "\n".join(out) + "\n"


def gear_index(gamedata, finder_root):
    cfg = json.loads((finder_root / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    art = json.loads((finder_root / "calc" / "tools" / "items" / "item_art.json").read_text(encoding="utf-8"))
    src = json.loads((gamedata / "items.json").read_text(encoding="utf-8"))
    bases = {}
    for b in src["bases"].values():
        if b["name"] in bases and b.get("hidden"):
            continue
        row = {"n": b["name"], "t": b["type"], "a": art["bases"].get(b["name"])}
        for key, name in (("s", "sub_type"), ("l", "socket_limit"), ("h", "hidden")):
            if b.get(name):
                row[key] = b[name]
        req = b.get("req") or {}
        if req.get("level"):
            row["r"] = req["level"]
        row["q"] = [req.get("str") or 0, req.get("dex") or 0, req.get("int") or 0]
        bases[b["name"]] = row
    old = src.get("renamed_bases") or {}
    uniques, lost = [], []
    folder = pathlib.Path(cfg["pob_src_path"]) / "Data" / "Uniques"
    for file in sorted(folder.glob("*.lua")):
        for raw in re.findall(r"\[\[(.*?)\]\]", file.read_text(encoding="utf-8"), re.S):
            text = unique_text(raw)
            lines = text.splitlines()
            # A base pode mudar com a variante: vale a da última, a mesma que o motor escolhe.
            found = [n for n in (re.sub(r"^\{[^}]*\}", "", x) for x in lines[2:12]) if old.get(n, n) in bases]
            base = found[-1] if found else None
            if not base:
                lost.append(lines[1])
                continue
            uniques.append({"n": lines[1], "b": old.get(base, base), "x": text, "a": art["uniques"].get(lines[1])})
    if lost:
        print(f"uniques sem base conhecida, fora do catálogo: {', '.join(lost)}", file=sys.stderr)
    runes = [{"n": r["name"], "a": art["runes"].get(r["name"]),
              "s": {t: {"l": s["lines"], "b": (s.get("bonded") or {}).get("lines") or [], "k": s["kind"], "r": s.get("level_req") or 0}
                    for t, s in r["slots"].items()}} for r in src["runes"].values()]
    return {"bases": sorted(bases.values(), key=lambda b: (b["t"], b.get("r", 0), b["n"])), "uniques": uniques, "runes": runes}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    gamedata, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    sizes = {}
    if (gamedata / "skills.json").exists():
        sizes["skills.json"] = write(out / "skills.json", skills_index(gamedata))
    # vida e dano do monstro por nível: é o que as medalhas de conteúdo usam
    if (gamedata / "monster.json").exists():
        tables = json.loads((gamedata / "monster.json").read_text(encoding="utf-8"))["tables"]
        sizes["monster.json"] = write(out / "monster.json", {k: tables[k] for k in ("life", "damage")})
    finder_root = pathlib.Path(__file__).resolve().parents[3]
    try:
        sizes["tree.json"] = write(out / "tree.json", tree_index(gamedata, finder_root))
    except (OSError, KeyError) as e:
        print(f"árvore: sem índice ({e}); a vista Árvore não aparece", file=sys.stderr)
    try:
        sizes["gear.json"] = write(out / "gear.json", gear_index(gamedata, finder_root))
    except (OSError, KeyError) as e:
        print(f"equipamento: sem índice ({e}); a vista Equipamento não aparece", file=sys.stderr)
    trade = gamedata.parent / "trade.json"  # ui/tools/fetch_trade.py
    if trade.exists():
        sizes["trade.json"] = write(out / "trade.json", json.loads(trade.read_text(encoding="utf-8")))
    for name, size in sizes.items():
        print(f"indice {name}: {size} bytes")


if __name__ == "__main__":
    main()
