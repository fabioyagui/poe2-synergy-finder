"""Gera calc/oracle/cases/10-arvore-*.json: árvores de ~20 e ~80 pontos por classe, montadas no PoB do Finder.

Uso: python calc/tools/statmap/make_cases.py   (roda o laboratório do Finder; ~1 min)

Para cada classe: cresce a árvore a partir do início da classe pelo grafo que o PoB devolve, indo sempre ao nó mais
próximo que mexe em Life, Mana ou atributos (e que o statmap modela), mais alguns nós da ascendência. Os ids gravados
são os que o PoB manteve depois de aplicar a árvore (`lab.allocated()`).

Nós "+5 to any Attribute": o comparador (`oracle/parity.py`) não grava a escolha no PoB, então
- os casos sem `attribute_choices` comparam direto com o PoB (lá e no motor o nó sem escolha não dá nada);
- os casos `-atributos` levam a escolha em `build.attribute_choices` e o gabarito em `esperado`, medido aqui no mesmo
  PoB com `Lab.attribute_override` (o `<AttributeOverride>` do XML).
"""
from __future__ import annotations

import collections
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
FINDER = CALC.parent
FIELDS = ["Str", "Dex", "Int", "Life", "Mana"]
WANTED = {"Life", "Mana", "Str", "Dex", "Int"}
PLANS = [("Warrior", "Warbringer"), ("Witch", "Infernalist"), ("Ranger", "Deadeye"), ("Monk", "Invoker")]
SIZES = [(20, 20, 0), (80, 75, 6)]  # (pontos da árvore, nível, nós de ascendência)


def interesting(passives: dict, statmap: dict) -> set[int]:
    """Nós com todas as linhas no statmap e pelo menos uma que mexe nos campos comparados."""
    out = set()
    for node in passives.values():
        lines = node["stats"]
        keys = [l["id"] or "texto:" + " ".join(l["text"].split()).lower() for l in lines]
        if lines and all(k in statmap for k in keys) and any(e["stat"] in WANTED and "target" not in e for k in keys for e in statmap[k]):
            out.add(node["id"])
    return out


def grow(ctx: list[dict], start: int, budget: int, targets: set[int], allowed) -> list[int]:
    """Ordem de alocação: caminho mais curto até o alvo mais próximo, repetido até gastar `budget` nós."""
    by_id = {n["id"]: n for n in ctx}
    have, order = {start}, []
    while len(order) < budget:
        prev, queue, found = {i: None for i in have}, collections.deque(sorted(have)), None
        fallback = None
        while queue and found is None:
            cur = queue.popleft()
            for nxt in sorted(by_id[cur]["links"]):
                if nxt in prev or nxt not in by_id or not allowed(by_id[nxt]):
                    continue
                prev[nxt] = cur
                fallback = fallback or nxt
                if nxt in targets:
                    found = nxt
                    break
                queue.append(nxt)
        found = found or fallback
        if found is None:
            break
        path = []
        while found not in have:
            path.append(found)
            found = prev[found]
        for node in reversed(path):
            if len(order) < budget:
                order.append(node)
                have.add(node)
    return order


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    data = CALC / "gamedata" / "1.0"
    passives = {n["id"]: n for n in json.loads((data / "passives.json").read_text(encoding="utf-8"))}
    statmap = json.loads((data / "statmap.json").read_text(encoding="utf-8"))
    targets = interesting(passives, statmap)
    os.chdir(FINDER)
    sys.path.insert(0, str(FINDER))
    from src.lab import Lab
    cases = []
    with Lab() as lab:
        for cls, asc in PLANS:
            for points, level, asc_points in SIZES:
                ascendancy = asc if asc_points else None
                lab.new_build(cls, level, ascendancy)
                ctx = lab.tree_context()["nodes"]
                starts = {n["id"] for n in ctx if n["kind"] in ("ClassStart", "AscendClassStart")}
                root = next(n["id"] for n in ctx if n["kind"] == "ClassStart" and n["allocated"])
                main_tree = lambda n: not n.get("ascendancy") and n["kind"] in ("Normal", "Notable") and n["links"]
                nodes = grow(ctx, root, points, targets, main_tree)
                if asc_points:
                    asc_root = next(n["id"] for n in ctx if n["kind"] == "AscendClassStart" and n["allocated"])
                    nodes += grow(ctx, asc_root, asc_points, targets, lambda n: n.get("ascendancy") == asc and n["kind"] in ("Normal", "Notable"))
                lab.set_nodes(cls, nodes, ascendancy)
                kept = sorted(lab.allocated() - starts)
                dropped = sorted(set(nodes) - set(kept))
                attrs = [i for i in kept if passives[i]["kind"] == "attribute"]
                hit = [i for i in kept if i in targets]
                build = {"class": cls, "level": level, "passives": kept}
                if ascendancy:
                    build["ascendancy"] = ascendancy
                name = f"arvore-{cls.lower()}-{points}" + (f"-{asc.lower().replace(' ', '-')}" if ascendancy else "")
                nota = (f"{len(kept)} nós que o PoB manteve ({len(attrs)} de atributo sem escolha: não dão nada no PoB nem no motor; "
                        f"{len(hit)} mexem em Life, Mana ou atributos); sem itens nem skills"
                        + (f"; o PoB podou {dropped}" if dropped else ""))
                cases.append({"name": name, "nota": nota, "build": build, "fields": FIELDS})
                if points < 80:
                    continue
                # Mesma árvore com a escolha dos nós de atributo: Str, Dex, Int em rodízio.
                choice = {i: ("Str", "Dex", "Int")[n % 3] for n, i in enumerate(attrs)}
                lab.attribute_override(*[[i for i in attrs if choice[i] == k] for k in ("Str", "Dex", "Int")])
                if lab.allocated() - starts != set(kept):
                    raise SystemExit(f"{name}: a árvore mudou ao gravar a escolha de atributos")
                measured = lab.stats(FIELDS)
                cases.append({"name": name + "-atributos",
                              "nota": (f"a árvore de {name} com os {len(attrs)} nós '+5 to any Attribute' escolhidos (Str, Dex, Int em rodízio). "
                                       "`esperado` = PoB 0.27.0 medido por tools/statmap/make_cases.py com <AttributeOverride> no XML "
                                       "(Lab.attribute_override), porque oracle/parity.py monta a árvore sem a escolha"),
                              "build": dict(build, attribute_choices={str(i): k for i, k in choice.items()}),
                              "fields": FIELDS, "esperado": {f: measured[f] for f in FIELDS}})
                print(name, len(kept), "nós;", len(attrs), "de atributo;", measured)
    path = CALC / "oracle" / "cases" / "10-arvore-classes.json"
    path.write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{path.relative_to(CALC)}: {len(cases)} casos")


if __name__ == "__main__":
    main()
