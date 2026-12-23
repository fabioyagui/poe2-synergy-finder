"""Caminho mais curto na árvore do PoB (TreeData/1_0/tree.json) do início da classe até um nó ou até o socket de
joia mais próximo. Só para montar casos de gabarito (joias em sockets da árvore). Só leitura.

Uso: python calc/tools/items/tree_path.py Warrior [id do nó]
"""
from __future__ import annotations

import collections
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pob_oracle  # noqa: E402


def load_tree() -> dict:
    src = Path(pob_oracle.engine_config()["pob_src_path"])
    return json.loads((src / "TreeData" / "1_0" / "tree.json").read_text(encoding="utf-8"))


def path_to(class_name: str, target: int | None = None, tree: dict | None = None, skip: int = 0) -> list[int]:
    """Ids do caminho (sem o nó de início da classe), terminando no alvo; sem alvo, no socket de joia mais próximo
    (`skip` pula os n primeiros achados). Nós de ascendência e de início de classe ficam de fora."""
    tree = tree or load_tree()
    nodes = {int(k): v for k, v in tree["nodes"].items() if str(k).lstrip("-").isdigit()}
    links: dict[int, set[int]] = collections.defaultdict(set)
    for nid, node in nodes.items():
        for c in node.get("connections", []):
            links[nid].add(int(c["id"]))
            links[int(c["id"])].add(nid)
    start = next(nid for nid, n in nodes.items() if class_name in n.get("classesStart", []))
    seen, queue = {start: None}, collections.deque([start])
    while queue:
        cur = queue.popleft()
        hit = cur == target if target is not None else bool(nodes[cur].get("isJewelSocket"))
        if hit and cur != start:
            if target is None and skip > 0:
                skip -= 1
            else:
                out = []
                while cur != start:
                    out.append(cur)
                    cur = seen[cur]
                return out[::-1]
        for nxt in sorted(links[cur]):
            n = nodes.get(nxt)
            if n is None or nxt in seen or n.get("ascendancyName") or n.get("classesStart") or n.get("isOnlyImage"):
                continue
            seen[nxt] = cur
            queue.append(nxt)
    raise SystemExit("sem caminho")


if __name__ == "__main__":
    print(path_to(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else None))
