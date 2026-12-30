"""Genesis Tree, subárvore Breach e Atlas principal, lidos do cliente do jogo. Uso, na raiz do Finder:

    python calc/ui/modules/farm/build_breach.py

Grava data/breach.json (nós, ligações, textos, limites e Hiveblood por nível) e art/breach/ (imagens; fora do git e do site público).
No cliente a Genesis Tree se chama Brequel. Nada vem de site: posição e ligação saem dos grafos .psg; texto, das stat descriptions;
limite de pontos por ramo, do último campo de brequelpassivesubtrees (sem nome no spec do PoB).
"""
import json
import math
import re
import struct
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[3]))
from src.farm import datc64, gamedata  # noqa: E402

TREE, ATLAS = "metadata/leagueskillgraphs/chayulatreepassiveskillgraph.psg", "metadata/atlasskillgraphs/atlasskillgraph.psg"
TABLES = ("passiveskills", "stats", "baseitemtypes", "itemvisualidentity", "keywordpopups", "passiveskillvarianttypes", "passiveskilltreeuiart",
          "passiveskilltreenodeframeart", "brequelpassivesubtrees", "brequelfruittypes", "brequelitemresourcevalues")
# O primeiro que descreve um stat vence: o atlas antes do geral. As de variante são a frase curta das opções ("Fire"): só na falta da inteira.
TEXTS = ("atlas_stat_descriptions", "map_stat_descriptions", "endgame_map_stat_descriptions", "passive_skill_stat_descriptions", "stat_descriptions",
         "atlas_variant_stat_descriptions", "passive_skill_variant_stat_descriptions")
WOMBS = ("Currency", "Rings", "Amulets", "Belts")  # Breachstones existe no cliente, mas sem passivas
RADII, SLOTS = (0, 82, 162, 335, 493, 662, 846, 251, 1080, 1322), (1, 12, 24, 24, 72, 72, 72, 24, 72, 144)  # órbitas da árvore do jogo
CORE_POINTS = 75  # notas da 1.0.0 (post 683); é uma por passiva: no fim todas entram, e só a ordem e as opções mudam
# Stats que o Atlas dá à Genesis Tree -> ramos que ganham os pontos.
GRANTS = {"dummy_display_breach_tree_passives_for_each_tree": WOMBS, "dummy_display_breach_tree_passives_for_amulet_tree": ("Amulets",),
          "dummy_display_breach_tree_passives_for_currency_tree": ("Currency",)}
# Sem frase no cliente. O texto segue o das outras opções da mesma passiva; None = stat repetido de outro, que o jogo não mostra.
MISSING = {"brequel_reward_no_minion_catalysts": "Cannot Birth Necrotic Catalysts", "brequel_reward_additional_jewel_catalyst_same_type_chance_%": None,
           "brequel_reward_additional_jewel_catalyst_different_type_chance_%": None}


def graph(path):
    """Grafo .psg versão 3: [(x, y, [(nó, raio, posição, [(vizinho, órbita)])])]."""
    raw, at = path.read_bytes(), 0

    def read(form):
        nonlocal at
        out = struct.unpack_from("<" + form, raw, at)
        at += struct.calcsize("<" + form)
        return out
    if read("H")[0] & 255 != 3:  # o segundo byte passou a 1 na 1.0, com o mesmo formato
        raise SystemExit(f"{path.name}: versão nova do grafo")
    at += 11
    read(f"{read('i')[0]}q")  # os inícios
    groups = []
    for _ in range(read("i")[0]):
        x, y, _, _, _ = read("ffiiB")
        groups.append((x, y, [(*read("iii"), [read("ii") for _ in range(read("i")[0])]) for _ in range(read("i")[0])]))
    if at != len(raw):
        raise SystemExit(f"{path.name}: sobraram {len(raw) - at} bytes")
    return groups


def place(groups, keep):
    """Posição de cada nó e as ligações entre os que ficam; ligação curva leva o centro e o raio."""
    at = {}
    for x, y, nodes in groups:
        for node, ring, slot, _ in nodes:
            if node in keep:
                a = 2 * math.pi * slot / SLOTS[ring]
                at[node] = (x + RADII[ring] * math.sin(a), y - RADII[ring] * math.cos(a))
    edges, seen = [], set()
    for _, _, nodes in groups:
        for node, _, _, near in nodes:
            for other, orbit in near:
                if node not in at or other not in at or frozenset((node, other)) in seen:
                    continue
                seen.add(frozenset((node, other)))
                edge, (x1, y1), (x2, y2) = [node, other], at[node], at[other]
                r = RADII[abs(orbit)] if 0 < abs(orbit) < len(RADII) else 0
                far = math.hypot(x2 - x1, y2 - y1)
                if 0 < far < 2 * r:
                    edge += [r, 1 if orbit > 0 else 0]
                edges.append(edge)
    return {k: (round(x), round(y)) for k, (x, y) in at.items()}, edges


def main():
    version = gamedata.game_version()
    raw, spec = gamedata.GAME_DIR / f"raw-{version}", gamedata._spec()  # pasta por versão: o extrator não troca arquivo que já existe
    want = [f"data/balance/{t}.datc64" for t in TABLES] + [f"data/statdescriptions/{t}.csd" for t in TEXTS] + [TREE, ATLAS]
    if len(gamedata.extract(want, raw)) != len(want):
        raise SystemExit("faltou arquivo do cliente")
    table = {t: datc64.read(raw / f"data/balance/{t}.datc64", t, spec) for t in TABLES}
    descs = {}
    for name in TEXTS:
        for k, v in gamedata.parse_csd((raw / f"data/statdescriptions/{name}.csd").read_bytes().decode("utf-16", errors="replace")).items():
            descs.setdefault(k, v)
    stats, passives = table["stats"], table["passiveskills"]
    variants = [r["Id"] for r in table["passiveskillvarianttypes"].rows()]
    rows, by_node, tree, atlas = [], {}, graph(raw / TREE), graph(raw / ATLAS)
    near = {}
    for _, _, nodes in atlas:
        for n, _, _, links in nodes:
            for other, _ in links:
                near.setdefault(n, set()).add(other)
                near.setdefault(other, set()).add(n)

    def reach(start):
        seen, queue = {start}, [start]
        while queue:
            for other in near.get(queue.pop(), ()):
                if other not in seen:
                    seen.add(other)
                    queue.append(other)
        return seen
    every = [passives.row(i) for i in range(passives.count)]
    core = reach(next(r["PassiveSkillNodeId"] for r in every if r["Id"] == "AtlasGenericStart"))
    # As opções de um nó de escolha não estão no grafo: vêm pelo começo do Id.
    stems = tuple(variants[r["VariantType"]].rstrip("_") for r in every if r["PassiveSkillNodeId"] in core and r["VariantType"] is not None)
    for r in every:
        if r["Id"].startswith(("BrequelTree", "AtlasBreach", *stems)) or r["PassiveSkillNodeId"] in core:
            rows.append(r)
            by_node[r["PassiveSkillNodeId"]] = r
    orphan = set()

    def effects(r):
        """[[stat, valor, frase com {0}]]: a frase deixa a página somar o mesmo stat de vários nós."""
        out = []
        values = {stats.row(s)["Id"]: r[f"Stat{k + 1}"] for k, s in enumerate(r["Stats"])}
        said = set()
        for stat, value in values.items():
            if stat in MISSING:
                line = MISSING[stat]
            elif stat not in descs:
                orphan.add(stat)  # o jogo também não mostra: só avisa quem gera
                line = None
            else:
                block = descs[stat]["stats"]
                line = "\n".join(gamedata.describe({k: values[k] for k in block if k in values}, descs)).replace("\r", "")
                if line in said:  # dois stats, uma frase
                    continue
                said.add(line)
                if len([k for k in block if k in values]) == 1:
                    many = "\n".join(gamedata.describe({stat: value + 1}, descs)).replace("\r", "")
                    mark = re.sub(rf"(?<![\d.]){abs(value) + 1 if value >= 0 else abs(value) - 1}(?![\d.])", "{0}", many, count=1)
                    if "{0}" in mark and mark.replace("{0}", str(abs(value))) == line:
                        line = mark
            if line is not None:
                out.append([stat, value, line])
        return out

    def options(r):
        """As escolhas de um nó: passivas com o mesmo Id e uma letra no fim. As que o jogo marca [DNT] não existem para o jogador."""
        if r["VariantType"] is None:
            return []
        stem = variants[r["VariantType"]].rstrip("_")
        found = [o for o in rows if re.fullmatch(re.escape(stem) + r"[a-zA-Z]_*", o["Id"]) and "[DNT" not in o["Name"]]
        return [{"i": o["PassiveSkillNodeId"], "n": o["Name"].split(": ", 1)[-1], "fx": effects(o)} for o in found]

    art = {}

    def node(i, at, kind=None):
        r, opts = by_node[i], options(by_node[i])
        out = {"i": i, "x": at[0], "y": at[1], "k": kind or ("choice" if opts else "notable" if r["Notable"] or r["Keystone"] else "small"), "n": r["Name"], "fx": effects(r)}
        if opts:
            out["opt"] = opts
        if r["Icon"] and "MasteryBlank" not in r["Icon"]:
            out["c"] = gamedata.art_key(r["Icon"])
            art[out["c"]] = r["Icon"]
        return out

    data = {"version": version, "wombs": [], "nodes": [], "edges": []}
    keep = {n for _, _, nodes in tree for n, *_ in nodes if n in by_node and "StartNode" not in by_node[n]["Id"] and "Breachstones" not in by_node[n]["Id"]}
    at, data["edges"] = place(tree, keep)
    slots = {}
    for i in sorted(at):
        name = re.match(r"BrequelTree(Currency|Rings|Amulets|Belts)", by_node[i]["Id"])[1]
        slot = "Slot" in by_node[i]["Id"]
        if slot:
            slots[name] = i
        data["nodes"].append({**node(i, at[i], "start" if slot else None), "w": name})

    trees, wide = table["brequelpassivesubtrees"], table["brequelpassivesubtrees"].row_size
    points = {trees.row(i)["Id"]: struct.unpack_from("<i", trees.raw, 4 + (i + 1) * wide - 4)[0] for i in range(trees.count)}
    items, looks = table["baseitemtypes"], table["itemvisualidentity"]
    fruit = {}
    for i, f in enumerate(table["brequelfruittypes"].rows()):
        base = items.row(f["BaseItemType"])
        fruit[base["Id"].rsplit("Fruit", 1)[1]] = (i, base["Name"], looks.row(base["ItemVisualIdentityKey"])["DDSFile"])
    costs, cw = table["brequelitemresourcevalues"], table["brequelitemresourcevalues"].row_size
    blood = {}
    for i in range(costs.count):  # nível, tipo de Wombgift, três zeros, Hiveblood
        level, kind, *_, cost = struct.unpack_from("<6i", costs.raw, 4 + i * cw)
        blood.setdefault(kind, {})[level] = cost
    for name in WOMBS:
        index, gift, look = fruit[name.rstrip("s") if name != "Currency" else name]
        art[f"gift-{name.lower()}"] = look
        data["wombs"].append({"id": name, "gift": gift, "points": points[name], "slot": slots[name], "blood": [blood[index][k] for k in sorted(blood[index])]})
    data["noPassives"] = fruit["Breachstone"][1]
    for w in data["wombs"]:
        if not 5 <= w["points"] <= 40 or len(w["blood"]) != 100:
            raise SystemExit(f"limite ou Hiveblood fora do esperado em {w['id']}: a tabela mudou de formato")

    keep = {n for _, _, nodes in atlas for n, *_ in nodes if n in by_node and by_node[n]["Id"].startswith("AtlasBreach")}
    at, edges = place(atlas, keep)
    nodes = [node(i, at[i], "start" if by_node[i]["Id"] == "AtlasBreachStart" else None) for i in sorted(at)]
    for n in nodes:
        n["give"] = {w: value for stat, value, _ in n["fx"] if stat in GRANTS for w in GRANTS[stat]} or None
        n["fx"] = [[stat, value, text] for stat, value, text in n["fx"]]
        if by_node[n["i"]]["Requirement"] is not None:
            n["need"] = "Requires defeating the Breach Pinnacle Boss"
    data["atlas"] = {"start": next(n["i"] for n in nodes if n["k"] == "start"), "points": len(nodes) - 1, "nodes": [{k: v for k, v in n.items() if v is not None} for n in nodes], "edges": edges}
    at, edges = place(atlas, {n for n in core if n in by_node and not by_node[n]["FreeAllocate"]})  # as grátis vêm de entrar num mapa único
    nodes = [node(i, at[i], "start" if by_node[i]["Id"] == "AtlasGenericStart" else None) for i in sorted(at)]
    if len(nodes) - 1 != CORE_POINTS:
        raise SystemExit(f"Atlas principal com {len(nodes) - 1} passivas: confira os {CORE_POINTS} pontos")
    data["core"] = {"start": next(n["i"] for n in nodes if n["k"] == "start"), "points": CORE_POINTS, "nodes": nodes, "edges": edges}
    words = {r["Id"]: gamedata.clean_markup(r["Description"]).replace("\r", "") for r in table["keywordpopups"].rows() if r["Id"] in ("Surpassing", "Hiveblood")}
    data["words"] = words
    if orphan:
        print("sem frase no cliente:", sorted(orphan))

    looks, frames = table["passiveskilltreeuiart"].rows(), table["passiveskilltreenodeframeart"]
    for tag, name in (("tree", "BrequelSkillTree"), ("atlas", "Atlas")):
        look = next(r for r in looks if r["Id"] == name)
        for kind, field in (("small", "PassiveFrame"), ("notable", "NotableFrame"), ("choice", "MultipleChoiceFrame" if look["MultipleChoiceFrame"] is not None else "KeystoneFrame")):
            for state, column in (("off", "Normal"), ("can", "CanAllocate"), ("on", "Active")):
                art[f"{tag}-{kind}-{state}"] = frames.row(look[field])[column]
    art["back"] = "Art/2DArt/UIImages/InGame/BreachLeague/BreachTreePassiveBackground"
    art["atlas-back"] = "Art/2DArt/UIImages/InGame/AtlasScreen/PrecursorTheme/BreachSubTreeBG"
    done, folder, index = gamedata.build_art(list(art.values())), HERE / "art/breach", {}
    folder.mkdir(parents=True, exist_ok=True)
    for key, path in sorted(art.items()):
        if path not in done:
            continue
        with Image.open(gamedata.ART_DIR / f"{done[path]}.png") as im:
            im = im.convert("RGBA")
            side = 1400 if key.endswith("back") else 160
            im.thumbnail((side, side), Image.LANCZOS)
            im.save(folder / f"{key}.webp", quality=84, method=6)
        index[key] = f"{key}.webp"
    (folder / "index.json").write_text(json.dumps(index), encoding="utf-8")
    out = HERE / "data/breach.json"
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(data['nodes'])} nós, {len(data['edges'])} ligações, limites {[(w['id'], w['points']) for w in data['wombs']]}, atlas {data['atlas']['points']}, principal {len(data['core']['nodes']) - 1}, {len(index)} imagens; sem imagem: {[k for k in art if k not in index]}; {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
