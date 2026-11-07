"""Detector de amplificador universal: quanto cada ascendência melhora uma bateria de skills variadas.

O método de âncoras procura um "more" que paga muito numa skill. O Gemling Legionnaire (2% no dia 3 da Runes of
Aldur, 37,5% no dia 3 da Forbidden Rites) é o contrário: fortalece as gems (nível, qualidade, supports) e por isso
vale para qualquer skill. Medido em 2026-11-07: +5% a +72% em 8 de 8 skills, sem árvore.

Para cada ascendência e cada skill da bateria: personagem da classe base no nível pedido, arma branca da família da
skill, gem com qualidade, sem árvore e sem supports. Mede o DPS sem ascendência e com os melhores `pontos` da
ascendência para aquela skill. A escolha dos nós é gulosa em uma passada: cada notável (com o caminho que o PoB
calcula até ele) é medido sozinho, e os de maior ganho por ponto entram em ordem até acabar o orçamento. Nó de
escolha (Implanted Gems) entra pelas opções. Nenhum nó é escolhido à mão, então a comparação entre ascendências é
justa dentro das condições.

Sinal de amplificador universal: mediana alta do ganho e fração alta de skills que ganham pelo menos `LIMIAR`.
Ascendência que só paga numa família de skill aparece com mediana baixa e máximo alto. O número vale nas condições
acima (sem árvore, sem gear, sem supports); condição de inimigo ou carga que a ascendência dá não é ligada, e o que o
PoB não modela mede 0.
"""
from __future__ import annotations

import hashlib
import json
import statistics
from collections import defaultdict

from src import storage

# (skill, família de arma em data.FAMILY): spell, ataque, minion e DoT, nos três atributos e nas armas do jogo.
BATERIA = (
    ("Spark", "Elemental"), ("Fireball", "Elemental"), ("Arc", "Elemental"), ("Frost Bomb", "Elemental"),
    ("Essence Drain", "Occult"), ("Contagion", "Occult"), ("Skeletal Warrior", "Occult"),
    ("Volcano", "Primal"),
    ("Ice Shot", "Bow"), ("Lightning Arrow", "Bow"),
    ("Explosive Grenade", "Crossbow"), ("Galvanic Shards", "Crossbow"),
    ("Boneshatter", "Mace"), ("Earthquake", "Mace"),
    ("Falling Thunder", "Quarterstaff"), ("Tempest Bell", "Quarterstaff"),
    ("Twister", "Spear"), ("Explosive Spear", "Spear"),
)
LIMIAR = 0.15
# Acúmulos que o PoB liga no máximo por padrão e que dependem de jogo (config honesta, metodo/etapas.md regra 8).
# 2026-11-07: o Acolyte of Chayula saía com +131% de mediana porque o PoB supõe 10 Flames roxas coletadas
# (`purpleFlameStacks`); com 0 Flames o ganho cai para +8–22% nas skills testadas.
HONEST_CONFIG = {"purpleFlameStacks": 0, "touchedDebuffsCount": 0}
CACHE = storage.DATA / "cache" / "amplifier"
REPORTS = storage.ROOT / "builds-teste" / "amplificador"


def _dps(lab) -> float:
    s = lab.stats(["CombinedDPS", "TotalDPS"], minion=True)
    minion = s.pop("minion", None) or {}
    own = s.get("CombinedDPS") or s.get("TotalDPS") or 0
    return float(own or minion.get("CombinedDPS") or minion.get("TotalDPS") or 0)


def ascendancy_nodes(tree: dict, ascendancy: str) -> tuple[list[int], dict, dict]:
    """(candidatos, {id: nome}, {opção: nó de escolha}) de uma ascendência: notáveis e opções de nó de escolha."""
    names, out, parent = {}, [], {}
    nodes = tree.get("nodes") or {}
    for key, node in nodes.items():
        if not isinstance(node, dict) or node.get("ascendancyName") != ascendancy:
            continue
        names[int(key)] = node.get("name", key)
        if node.get("isMultipleChoice"):
            for c in node.get("connections") or []:
                parent[int(c["id"])] = int(key)
        if node.get("isAscendancyStart") or node.get("isMultipleChoice"):
            continue
        if node.get("isNotable") or node.get("isMultipleChoiceOption"):
            out.append(int(key))
    # O PoB também não traça caminho até o nó de escolha: guarda o nó anterior a ele (o que liga nele).
    choices = set(parent.values())
    for other_key, other in nodes.items():
        if isinstance(other, dict) and other.get("ascendancyName") == ascendancy and not other.get("isMultipleChoice"):
            for c in other.get("connections") or []:
                if int(c["id"]) in choices:
                    parent.setdefault(("antes", int(c["id"])), int(other_key))
    return sorted(out), names, parent


def _key(*parts) -> str:
    return hashlib.sha1(json.dumps(parts, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()


def measure_skill(lab, class_name: str, ascendancy: str, skill: str, weapon: str | None, level: int, quality: int,
                  points: int, candidates: list[int], names: dict, config: dict, parent: dict | None = None) -> dict:
    """{base, melhor, nos:[nomes], ganho} de uma skill numa ascendência (base = mesma classe sem ascendência)."""
    from src.lab.engine import gem_level, normal
    glevel = gem_level(level)

    def setup(asc):
        lab.new_build(class_name, level, ascendancy=asc, weapon=normal(weapon) if weapon else None)
        group = lab.group([(skill, glevel, quality)])
        lab.select(group)
        lab.config(config)

    setup(None)
    base = _dps(lab)
    setup(ascendancy)
    start = lab.allocated()
    singles = []
    for node in candidates:
        # O caminho que o PoB calcula parte da árvore atual: volta ao início antes de cada nó, senão o caminho sai
        # curto (a partir do candidato anterior) e o nó é podado.
        lab.set_nodes(class_name, start, ascendancy)
        try:
            # Opção de nó de escolha (Neurological Implants): o PoB não traça caminho até ela; vai pelo nó-pai.
            choice = (parent or {}).get(node)
            if choice is None:
                path = [int(n) for n in lab.plan(node)["add_ids"]]
            else:
                before = parent[("antes", choice)]
                path = [int(n) for n in lab.plan(before)["add_ids"]] + [choice, node]
        except Exception:
            continue
        if not path or len(path) > points:
            continue
        lab.set_nodes(class_name, start | set(path), ascendancy)
        if node not in lab.allocated():
            continue
        singles.append(((_dps(lab) - base) / len(path), node, path))
    lab.set_nodes(class_name, start, ascendancy)
    chosen, spent = set(start), 0
    picked, used_choices = [], set()
    for gain, node, path in sorted(singles, reverse=True):
        if gain <= 0:
            break
        choice = (parent or {}).get(node)
        if choice is not None and choice in used_choices:
            continue  # nó de escolha: só uma opção (Implanted Gems -> um dos três Implants)
        if choice is not None:
            used_choices.add(choice)
        extra = [n for n in path if n not in chosen]
        if spent + len(extra) > points:
            continue
        chosen.update(extra)
        spent += len(extra)
        picked.append(names.get(node, str(node)))
    lab.set_nodes(class_name, chosen, ascendancy)
    best = _dps(lab) if picked else base
    return {"base": round(base, 1), "melhor": round(best, 1), "pontos": spent, "nos": picked,
            "ganho": round(best / base - 1, 4) if base > 0 else None}


def scan(ascendancies=None, level: int = 80, points: int = 8, quality: int = 20, bateria=BATERIA, progress=None,
         lab_factory=None) -> dict:
    """{ranking: [...], por_skill: {...}} para as ascendências pedidas (padrão: todas as do PoB)."""
    from src.lab import bench, data
    from src.lab.engine import Lab
    from src.lab.usage import _tree
    tree = _tree("")
    CACHE.mkdir(parents=True, exist_ok=True)
    config = {**bench.enemy_config(level), **HONEST_CONFIG}
    lab = (lab_factory or Lab)()
    results = defaultdict(dict)
    try:
        wanted = [(cls, asc) for cls, info in sorted(lab.classes.items()) for asc in sorted(info["ascendancies"])
                  if not ascendancies or asc in ascendancies]
        version = lab.req("get_tree")["tree"].get("treeVersion", "") if hasattr(lab, "req") else ""
        total, done = len(wanted) * len(bateria), 0
        for cls, asc in wanted:
            candidates, names, parent = ascendancy_nodes(tree, asc)
            for skill, family in bateria:
                weapon = data.weapon_for(family, level)
                key = CACHE / f"{_key(asc, skill, family, level, points, quality, version, candidates, config)}.json"
                if key.exists():
                    row = json.loads(key.read_text(encoding="utf-8"))
                else:
                    try:
                        row = measure_skill(lab, cls, asc, skill, weapon, level, quality, points, candidates, names,
                                            config, parent)
                    except Exception as exc:
                        row = {"erro": str(exc)[:160]}
                        lab.restart_if_dead()
                    key.write_text(json.dumps(row, ensure_ascii=False), encoding="utf-8")
                results[asc][skill] = {**row, "classe": cls}
                done += 1
                if progress:
                    progress(done, total, asc, skill)
    finally:
        lab.close()
    ranking = []
    for asc, rows in results.items():
        gains = [r["ganho"] for r in rows.values() if isinstance(r.get("ganho"), (int, float))]
        if not gains:
            continue
        top = sorted(((r["ganho"], s) for s, r in rows.items() if isinstance(r.get("ganho"), (int, float))),
                     reverse=True)
        ranking.append({"ascendencia": asc, "classe": next(iter(rows.values()))["classe"],
                        "mediana": round(statistics.median(gains), 4),
                        "amplitude": round(sum(1 for g in gains if g >= LIMIAR) / len(gains), 3),
                        "minimo": round(min(gains), 4), "maximo": round(max(gains), 4), "skills": len(gains),
                        "melhores": [f"{s} {g:+.0%}" for g, s in top[:3]]})
    ranking.sort(key=lambda r: (-(r["mediana"] * r["amplitude"]), -r["mediana"]))
    out = {"ok": True, "nivel": level, "pontos": points, "qualidade": quality, "limiar": LIMIAR,
           "bateria": [s for s, _f in bateria], "ranking": ranking, "por_skill": results,
           "condicoes": f"classe base L{level}, arma branca da família, gem {quality}% de qualidade, sem árvore, sem "
                        f"gear, sem supports, inimigo L{level} sem condições, acúmulos de jogo zerados ({', '.join(HONEST_CONFIG)}); "
                        f"melhores {points} pontos por skill "
                        "(gulosa em uma passada)."}
    out["relatorio"] = write_report(out)
    return out


def write_report(out: dict) -> str:
    REPORTS.mkdir(parents=True, exist_ok=True)
    lines = [f'# Amplificador universal — L{out["nivel"]}, {out["pontos"]} pontos de ascendência', "",
             out["condicoes"], "",
             f'Bateria ({len(out["bateria"])}): ' + ", ".join(out["bateria"]), "",
             f'| Ascendência | Classe | Mediana | Skills com ≥{out["limiar"]:.0%} | Mínimo | Máximo | Melhores |',
             "|---|---|---|---|---|---|---|"]
    for r in out["ranking"]:
        lines.append(f'| {r["ascendencia"]} | {r["classe"]} | {r["mediana"]:+.0%} | {r["amplitude"]:.0%} | '
                     f'{r["minimo"]:+.0%} | {r["maximo"]:+.0%} | {"; ".join(r["melhores"])} |')
    path = REPORTS / f'amplificador-L{out["nivel"]}-{out["pontos"]}p.md'
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return str(path)
