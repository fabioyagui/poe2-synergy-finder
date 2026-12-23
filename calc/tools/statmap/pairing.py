"""Liga cada linha de texto de um nó da árvore (tree.json do PoB) aos stat ids do jogo (RePoE), pelas traduções.

O RePoE dá, por nó, {stat_id: valor}; o tree.json do PoB dá as linhas de texto. As traduções do jogo
(stat_translations do RePoE) dizem que texto cada grupo de stats produz: renderizando o grupo com os valores do nó e
comparando com as linhas do PoB sabemos quais stat ids estão por trás de cada linha.
"""
from __future__ import annotations

import re

HANDLERS = {
    "negate": lambda v: -v, "multiply_by_minus_one": lambda v: -v,
    "divide_by_one_hundred": lambda v: v / 100, "divide_by_one_thousand": lambda v: v / 1000,
    "milliseconds_to_seconds": lambda v: v / 1000, "per_minute_to_per_second": lambda v: v / 60,
    "divide_by_ten": lambda v: v / 10, "divide_by_two": lambda v: v / 2, "divide_by_five": lambda v: v / 5,
    "divide_by_sixty": lambda v: v / 60, "divide_by_fifteen_0dp": lambda v: v / 15,
    "divide_by_ten_0dp": lambda v: v / 10, "divide_by_one_hundred_2dp": lambda v: v / 100,
    "divide_by_one_hundred_2dp_if_required": lambda v: v / 100,
    "milliseconds_to_seconds_0dp": lambda v: v / 1000, "milliseconds_to_seconds_1dp": lambda v: v / 1000,
    "milliseconds_to_seconds_2dp": lambda v: v / 1000, "milliseconds_to_seconds_2dp_if_required": lambda v: v / 1000,
    "per_minute_to_per_second_0dp": lambda v: v / 60, "per_minute_to_per_second_1dp": lambda v: v / 60,
    "per_minute_to_per_second_2dp": lambda v: v / 60, "per_minute_to_per_second_2dp_if_required": lambda v: v / 60,
    "divide_by_ten_1dp": lambda v: v / 10, "divide_by_ten_1dp_if_required": lambda v: v / 10,
    "divide_by_one_hundred_and_negate": lambda v: -v / 100, "divide_by_twenty": lambda v: v / 20,
    "divide_by_three": lambda v: v / 3, "divide_by_four": lambda v: v / 4, "divide_by_six": lambda v: v / 6,
    "divide_by_twelve": lambda v: v / 12, "divide_by_fifty": lambda v: v / 50, "times_twenty": lambda v: v * 20,
    "double": lambda v: v * 2, "plus_two_hundred": lambda v: v + 200, "times_one_point_five": lambda v: v * 1.5,
    "milliseconds_to_seconds_halved": lambda v: v / 2000, "locations_to_metres": lambda v: v / 10,
    "canonical_stat": lambda v: v, "30%_of_value": lambda v: v * 0.3, "60%_of_value": lambda v: v * 0.6,
    "negate_and_double": lambda v: -2 * v, "add_one": lambda v: v + 1,
}


def norm(text: str) -> str:
    """Texto normalizado para comparar e para a chave `texto:` do statmap (o motor faz o mesmo)."""
    text = re.sub(r"\[([^\]|]*\|)?([^\]]*)\]", r"\2", text)
    return re.sub(r"\s+", " ", text).strip().lower()


def number(v: float) -> str:
    r = round(v, 2)
    return str(int(r)) if r == int(r) else f"{r:g}"


class Translations:
    def __init__(self, files: list[list[dict]]):
        """`files`: listas de grupos do RePoE, a de passivas primeiro (ela vence a geral)."""
        self.index: dict[str, list[dict]] = {}
        self.unknown_handlers: set[str] = set()
        for order, groups in enumerate(files):
            for g in groups:
                if not isinstance(g.get("English"), list):
                    continue
                g = dict(g, _order=order)
                for sid in g["ids"]:
                    self.index.setdefault(sid, []).append(g)

    def render(self, group: dict, stats: dict) -> list[str] | None:
        values = [stats.get(i, 0) for i in group["ids"]]
        if not any(values):
            return None
        for variant in group["English"]:
            conds = variant.get("condition") or []
            if len(conds) != len(values):
                continue
            ok = True
            for v, c in zip(values, conds):
                hit = c.get("min", float("-inf")) <= v <= c.get("max", float("inf"))
                ok = ok and (not hit if c.get("negated") else hit)
            if not ok:
                continue
            shown = []
            for v, fmt, handlers in zip(values, variant["format"], variant["index_handlers"]):
                for h in handlers:
                    if h not in HANDLERS:
                        self.unknown_handlers.add(h)
                        return None
                    v = HANDLERS[h](v)
                if fmt == "ignore":
                    shown.append("")
                elif fmt.startswith("+"):
                    shown.append(("+" if v >= 0 else "") + number(v) + fmt[2:])
                else:
                    shown.append(number(v) + fmt[1:])
            text = re.sub(r"\{(\d+)(?::[^}]*)?\}", lambda m: shown[int(m.group(1))], variant["string"])
            return [l for l in text.replace("\\n", "\n").split("\n") if l.strip()]
        return None

    def reverse(self, line: str) -> dict | None:
        """Do texto para {stat_id: valor}, só para grupos de um stat e uma linha: acha a tradução com o mesmo
        esqueleto, testa os valores que os handlers permitem e só aceita o que renderiza de volta a mesma linha.
        Serve para linhas sem stats no RePoE (opções dos nós de atributo e dos nós trocados por classe)."""
        if not hasattr(self, "_skeletons"):
            self._skeletons: dict[str, list[dict]] = {}
            for groups in self.index.values():
                for g in groups:
                    if len(g["ids"]) != 1:
                        continue
                    for variant in g["English"]:
                        key = norm(re.sub(r"\{0(?::[^}]*)?\}", "#", variant["string"]))
                        if g not in self._skeletons.setdefault(key, []):
                            self._skeletons[key].append(g)
        target = norm(line)
        found = re.findall(r"[+-]?\d+(?:\.\d+)?", target)
        if len(found) != 1:
            return None
        x = float(found[0])
        hits = {}
        for g in sorted(self._skeletons.get(re.sub(r"[+-]?\d+(?:\.\d+)?", "#", target), []), key=lambda g: g["_order"]):
            for v in (x, -x, x * 60, -x * 60, x * 1000, x * 100, x * 10):
                if v == int(v) and [norm(r) for r in self.render(g, {g["ids"][0]: int(v)}) or []] == [target]:
                    hits.setdefault(g["_order"], {})[g["ids"][0]] = int(v)
                    break
        if not hits:
            return None
        best = hits[min(hits)]
        return best if len(best) == 1 else None

    def pair(self, stats: dict, lines: list[str]) -> tuple[list[dict], list[str]]:
        """Devolve (linhas, stats sem linha). Cada linha: {"text", "ids": {stat: valor} | None, "span": n}.

        Um grupo que rende várias linhas marca a primeira com os ids e `span` = quantas linhas ocupa.
        """
        wanted = [norm(l) for l in lines]
        out = [{"text": l, "ids": None, "span": 1} for l in lines]
        used: set[str] = set()
        taken: set[int] = set()
        for sid in stats:
            if sid in used:
                continue
            for group in sorted(self.index.get(sid, []), key=lambda g: g["_order"]):
                if any(i in used for i in group["ids"]):
                    continue
                rendered = self.render(group, stats)
                if not rendered:
                    continue
                target = [norm(r) for r in rendered]
                at = next((i for i in range(len(wanted) - len(target) + 1)
                           if wanted[i:i + len(target)] == target and not any(j in taken for j in range(i, i + len(target)))), None)
                if at is None:
                    continue
                out[at]["ids"] = {i: stats[i] for i in group["ids"] if i in stats}
                out[at]["span"] = len(target)
                for j in range(at, at + len(target)):
                    taken.add(j)
                    if j != at:
                        out[j]["ids"] = {}
                used.update(group["ids"])
                break
        return out, [s for s in stats if s not in used]
