"""Builds de fim de jogo nativas da árvore 1.0 para o placar das builds reais (`oracle/cases/60-real-builds.json`).

Uso (de qualquer pasta):
  python calc/tools/import/make_endgame_builds.py                # monta as que faltam e acrescenta ao manifesto e aos casos
  python calc/tools/import/make_endgame_builds.py --only titan   # só as que têm o texto no nome (regrava essas)
  python calc/tools/import/make_endgame_builds.py --dry          # monta e mostra os números do PoB, sem gravar

Duas origens, as duas locais (nada é baixado):
 1. `PERSONAGENS`: JSON do personagem na API da GGG já guardado em `builds-teste/` (só leitura), importado pelo código
    de importação do próprio PoB (`src/lab/snapshot_import.to_xml`, o botão Import do PoB).
 2. `endgame_specs.BUILDS`: builds montadas no laboratório do Finder (PoB 0.27.0, árvore 1_0): árvore crescida no
    grafo do PoB até os nós que o arquétipo pede, ascendência completa (8 pontos), nós "+5 to any Attribute" com a
    escolha gravada (`<AttributeOverride>`), raros com afixos de `items.json` e uniques de `Data/Uniques` (`labgear.py`),
    runas, joias nos sockets alocados, grupos de skill com supports e, onde o spec pede, o segundo conjunto de armas.
    São builds de teste do motor, não recomendações: ninguém otimizou nem conferiu se o personagem tem os pontos.

As builds antigas (`make_real_builds.py`, 31 casos) não são tocadas: este script só acrescenta entradas com
`"grupo": "1.0-fim-de-jogo"` ao manifesto e aos casos, e regrava as suas quando pedido.
"""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parent.parent
FINDER = CALC.parent
OUT = CALC / "oracle" / "builds" / "reais"
CASES = CALC / "oracle" / "cases" / "60-real-builds.json"
GRUPO = "1.0-fim-de-jogo"

sys.path.insert(0, str(HERE))
import labgear  # noqa: E402
from make_real_builds import FIELDS, MINION_FIELDS, describe  # noqa: E402

# (nome do caso, JSON relativo ao Finder, tipo)
PERSONAGENS = [
    ("knight-cetro-l85", "builds-teste/knight-cetro-l85-ggg.json",
     "personagem real (JSON da API da GGG, importado pelo PoB): cetro + escudo, Summon Squire concedido pela árvore"),
]


def grow(by_id: dict, have: set, budget: int, targets: set, allowed, limit: int = 10 ** 6) -> list[int]:
    """Caminho mais curto até o alvo mais próximo, repetido até gastar `budget` nós ou alcançar `limit` alvos
    (o de tools/statmap/make_cases.py)."""
    have, order, targets, reached = set(have), [], set(targets), 0
    while len(order) < budget and reached < limit:
        prev, queue, found = {i: None for i in have}, collections.deque(sorted(have)), None
        while queue and found is None:
            cur = queue.popleft()
            for nxt in sorted(by_id[cur]["links"]):
                if nxt in prev or nxt not in by_id or not allowed(by_id[nxt]):
                    continue
                prev[nxt] = cur
                if nxt in targets:
                    found = nxt
                    break
                queue.append(nxt)
        if found is None:
            break
        path = []
        while found not in have:
            path.append(found)
            found = prev[found]
        if len(order) + len(path) > budget:
            targets.discard(path[0])   # não cabe inteiro: tenta outro alvo
            continue
        for node in reversed(path):
            order.append(node)
            have.add(node)
        reached += 1
    return order


def plan_tree(lab, spec: dict) -> tuple[list[int], dict]:
    cls, asc, level = spec["classe"], spec["ascendencia"], spec["nivel"]
    lab.new_build(cls, level, asc)
    ctx = lab.tree_context()["nodes"]
    by_id = {n["id"]: n for n in ctx}
    root = next(n["id"] for n in ctx if n["kind"] == "ClassStart" and n["allocated"])
    asc_root = next(n["id"] for n in ctx if n["kind"] == "AscendClassStart" and n["allocated"])
    tree = spec["arvore"]
    rx = re.compile("|".join(tree["alvos"]), re.I)
    main = lambda n: not n.get("ascendancy") and n["kind"] in ("Normal", "Notable", "Socket") and n["links"]
    keystones = {n["id"] for n in ctx if n["kind"] == "Keystone" and n["name"] in tree.get("keystones", [])}
    allowed = lambda n: main(n) or n["id"] in keystones
    points = tree.get("pontos", level - 1 + 24)
    nodes: list[int] = []
    # 1) sockets de joia: os mais próximos do início (cada um custa o caminho até ele)
    sockets = {n["id"] for n in ctx if n["kind"] == "Socket" and not n.get("ascendancy")}
    nodes += grow(by_id, {root}, points, sockets, allowed, limit=tree.get("sockets", 0))
    # 2) keystones pedidos, 3) notáveis do arquétipo, 4) nós pequenos do arquétipo
    for wanted in (keystones,
                   {n["id"] for n in ctx if main(n) and n["kind"] == "Notable" and any(rx.search(s) for s in n["stats"])},
                   {n["id"] for n in ctx if main(n) and n["kind"] == "Normal" and any(rx.search(s) for s in n["stats"])}):
        nodes += grow(by_id, {root, *nodes}, points - len(nodes), wanted - set(nodes), allowed)
    # ascendência: 8 pontos, primeiro os notáveis pedidos
    in_asc = lambda n: n.get("ascendancy") == asc and n["kind"] in ("Normal", "Notable")
    asc_nodes: list[int] = []
    for wanted in ({n["id"] for n in ctx if in_asc(n) and n["name"] in tree.get("asc", [])},
                   {n["id"] for n in ctx if in_asc(n) and n["kind"] == "Notable"},
                   {n["id"] for n in ctx if in_asc(n)}):
        asc_nodes += grow(by_id, {asc_root, *asc_nodes}, 8 - len(asc_nodes), wanted - set(asc_nodes), in_asc)
    return nodes + asc_nodes, by_id


def build_spec(lab, spec: dict) -> tuple[str, dict]:
    cls, asc = spec["classe"], spec["ascendencia"]
    nodes, by_id = plan_tree(lab, spec)
    lab.set_nodes(cls, nodes, asc)
    kept = lab.allocated()
    dropped = sorted(set(nodes) - kept)
    # "+5 to any Attribute": rodízio pelos pesos do spec, ex. {"Str": 3, "Dex": 1}
    attrs = sorted(i for i in kept if i in by_id and by_id[i].get("is_attribute"))
    weights = spec.get("atributos", {"Str": 1, "Dex": 1, "Int": 1})
    cycle = [k for k, w in weights.items() for _ in range(w)]
    choice = {i: cycle[n % len(cycle)] for n, i in enumerate(attrs)}
    lab.attribute_override(*[[i for i in attrs if choice[i] == k] for k in ("Str", "Dex", "Int")])
    # Os grupos entram antes dos itens: um item que concede skill faz o PoB refazer a lista de grupos, e o índice
    # devolvido por `create_socket_group` deixa de valer no meio da montagem.
    for gems in spec["grupos"]:
        lab.group(gems)
    for slot, text in spec["itens"].items():
        lab.equip(slot, text)
    sockets = sorted(i for i in kept if i in by_id and by_id[i]["kind"] == "Socket")
    jewels = spec.get("joias", [])
    for node, text in zip(sockets, jewels):
        lab.equip(f"Jewel {node}", text)
    if spec.get("config"):
        lab.config(spec["config"])
    xml = lab.export_xml()
    # O grupo principal é achado no XML pelo nome da primeira gem (os grupos concedidos mudam as posições).
    wanted = spec["grupos"][spec.get("principal", 1) - 1][0][0]
    position = next((i for i, m in enumerate(re.finditer(r"<Skill\b([^>]*)>(.*?)</Skill>", xml, re.S), 1)
                     if 'source="' not in m.group(1) and re.search(r'<Gem\b[^>]*nameSpec="([^"]*)"', m.group(2))
                     and re.search(r'<Gem\b[^>]*nameSpec="([^"]*)"', m.group(2)).group(1).replace("&apos;", "'") == wanted), None)
    if position is None:
        raise SystemExit(f"grupo principal ({wanted}) não está no XML")
    lab.select(position, spec.get("ativa", 1))
    xml = lab.export_xml()
    if spec.get("conjunto2"):
        sys.path.insert(0, str(CALC / "tools" / "items"))
        import pob_extras
        xml = pob_extras.patch_xml(xml, {"useSecondWeaponSet": True})
        if not spec.get("grupos_no_conjunto1"):
            # Os grupos do autor passam a valer no conjunto 2 (a caixa "Set 2" do PoB). Sem isto o grupo principal fica
            # ligado só ao conjunto 1 e o PoB calcula a build nele (CalcSetup: GetSocketGroupWeaponSet).
            xml = re.sub(r"<Skill\b[^>]*>", lambda m: m.group(0) if 'source="' in m.group(0)
                         else re.sub(r'set2="[^"]*"', 'set2="true"', m.group(0)), xml)
    lab.load_xml(xml, spec["nome"])
    info = {"nos_pedidos": len(nodes), "nos_podados": dropped, "atributos": dict(collections.Counter(choice.values())),
            "sockets": len(sockets), "joias": min(len(sockets), len(jewels)), "joias_sem_socket": max(0, len(jewels) - len(sockets))}
    return lab.export_xml(), info


def features(xml: str) -> dict:
    spec = re.search(r"<Spec [^>]*>.*?</Spec>", xml, re.S).group(0)
    item_set = re.search(r"<ItemSet [^>]*>", xml).group(0)
    return {"uniques": len(re.findall(r"Rarity: UNIQUE", xml)),
            "joias": len(re.findall(r'<Socket [^>]*itemId="[1-9]', spec)),
            "runas": len(re.findall(r"^Rune: ", xml, re.M)),
            "armas_conjunto2": len(re.findall(r'<Slot [^>]*itemId="[1-9]\d*"[^>]*name="Weapon \d Swap"', xml)),
            "conjunto_ativo": int(re.search(r'weaponSet="(\d)"', item_set).group(1)) if "weaponSet" in item_set else 1,
            "atributos_escolhidos": sum(len(re.findall(r"\d+", v)) for v in re.findall(r'(?:str|dex|int)Nodes="([^"]*)"', spec)),
            "nos_conjunto_de_armas": sum(len(re.findall(r"\d+", v)) for v in re.findall(r'<WeaponSet\d nodes="([^"]*)"', spec)),
            "grupos": len(re.findall(r"<Skill\b", xml)),
            "grupos_concedidos": len(re.findall(r'<Skill\b[^>]*\bsource="', xml))}


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--todas", action="store_true", help="regrava também as que já estão no manifesto")
    args = ap.parse_args()
    os.chdir(FINDER)
    sys.path.insert(0, str(FINDER))
    from src.lab import Lab, hypothesis, snapshot_import
    if hypothesis.active():
        raise SystemExit("há uma hipótese de patch ligada no laboratório: desligue antes de gerar gabarito")
    import endgame_specs

    manifest_path = OUT / "manifesto.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    cases = json.loads(CASES.read_text(encoding="utf-8"))
    have = {b["nome"] for b in manifest["builds"]}
    jobs = [("personagem", n, rel, kind) for n, rel, kind in PERSONAGENS] + [("lab", s["nome"], s, s["tipo"]) for s in endgame_specs.BUILDS]
    names = [j[1] for j in jobs]
    if len(set(names)) != len(names):
        raise SystemExit("nomes repetidos nos specs")
    jobs = [j for j in jobs if (args.only.lower() in j[1].lower() if args.only else (args.todas or j[1] not in have))]
    done = 0
    with Lab() as lab:
        for origin, name, src, kind in jobs:
            extra = {}
            try:
                if origin == "personagem":
                    raw = (FINDER / src).read_text(encoding="utf-8")
                    xml, got = snapshot_import.to_xml(snapshot_import.character_of(json.loads(raw)), lab)
                    source, sha = src, hashlib.sha1(raw.encode("utf-8")).hexdigest()
                    extra = {"importado": {k: v for k, v in got.items() if k in ("class", "level", "league", "items", "nodes")}}
                else:
                    xml, extra = build_spec(lab, src)
                    source = "calc/tools/import/endgame_specs.py (montada no laboratório do Finder)"
                    sha = hashlib.sha1(json.dumps(src, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()
                lab.load_xml(xml, name)
                stats = lab.stats(["Life", "EnergyShield", "Mana", "Spirit", "Str", "Dex", "Int", "FireResist", "TotalDPS", "TotalDotDPS", "CombinedDPS", "Speed"], minion=True)
                xml = lab.export_xml()
            except (SystemExit, Exception) as exc:   # um spec com erro não derruba os outros
                print(f"!! {name}: {exc}")
                lab.restart_if_dead()
                continue
            minion = stats.pop("minion", None)
            d, f = describe(xml), features(xml)
            print(f"{name}: {d['classe']}/{d['ascendencia']} L{d['nivel']} nós {d['nos']} {d['skill_principal']} {d['supports']}\n"
                  f"   PoB {stats}{' | minion ' + str({k: minion.get(k) for k in ('Life', 'TotalDPS')}) if minion else ''}\n   {f} {extra}")
            if args.dry:
                continue
            target = OUT / f"{name}.xml"
            target.write_text(xml, encoding="utf-8", newline="\n")
            entry = {"nome": name, "grupo": GRUPO, "origem": source, "origem_sha1": sha,
                     "arquivo": str(target.relative_to(CALC)).replace("\\", "/"), "tipo": kind,
                     "arvore_origem": "1_0", "nos_origem": d["nos"], "nos_1_0": d["nos"],
                     "classe": d["classe"], "ascendencia": d["ascendencia"], "nivel": d["nivel"],
                     "skill_principal": d["skill_principal"], "supports": d["supports"], "minion_no_pob": bool(minion),
                     "conteudo": f, "montagem": extra}
            manifest["builds"] = [b for b in manifest["builds"] if b["nome"] != name] + [entry]
            case = {"name": f"real-{name}", "grupo": GRUPO, "xml": entry["arquivo"], "fields": FIELDS,
                    "nota": (f"Build de fim de jogo nativa da árvore 1.0 ({d['nos']} nós): {kind}. Origem: {source}. "
                             "Caso de medida do motor: difere por desenho, só entra com --reais. Inimigo e config: os do XML.")}
            if minion:
                case["minion_fields"] = MINION_FIELDS
            cases = [c for c in cases if c["name"] != case["name"]] + [case]
            done += 1
    if not args.dry and done:
        manifest["quando_fim_de_jogo"] = datetime.now().isoformat(timespec="seconds")
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        CASES.write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{done} builds gravadas; {len(cases)} casos em {CASES.relative_to(CALC)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
