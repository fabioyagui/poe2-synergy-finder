"""Perfil "hit grande + ailment + espalhador" (o padrão das builds do josiahyeet, lido em 2026-12-08).

Cadeia: (1) uma skill de hit grande e raro (o PoB mostra dano por uso em vez de DPS:
`base_skill_show_average_damage_instead_of_dps`), (2) um ailment que nasce desse hit (do tipo de dano ou do texto) e
(3) uma peça que leva o ailment do alvo para o pacote: espalha (Contagion, Herald of Plague, Wildfire, Hex Bloom) ou
explode na morte (Fiery Death, Bursting Plague, Rupture the Flesh). O Gemling entra como amplificador: o efeito
adicional de qualidade do Advanced Thaumaturgy, medido em `builds-teste/hit-por-uso/` quando existe.

Tudo é pista do texto do jogo e do mapa de economia (`ailment spread` e REPLICATES de ailment em `src/economy.py`),
não prova de sinergia: a cadeia precisa ser medida (PoB não modela espalhar) ou testada no jogo.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[2]
MEASURED = PROJECT / "builds-teste" / "hit-por-uso"

# Ailment que o hit de cada tipo de dano aplica. Elemental aplica por acúmulo; físico e caos precisam de chance
# (support, nó ou item), então valem como "com chance".
DAMAGE_AILMENT = {"fire": ("ignite",), "cold": ("chill", "freeze"), "lightning": ("shock", "electrocute"),
                  "physical": ("bleed",), "chaos": ("poison",)}
NEEDS_CHANCE = {"bleed", "poison"}
AILMENTS = {"ignite", "chill", "freeze", "shock", "electrocute", "bleed", "poison", "curse"}
# o que a peça espalha quando o texto não nomeia o ailment no mesmo trecho
SPREAD_HINTS = [
    (re.compile(r"chaos damage over time|contagion", re.I), ("poison", "curse", "chaos")),
    (re.compile(r"blood loss|bleed", re.I), ("bleed",)),
    (re.compile(r"shatter|frozen|freeze", re.I), ("freeze",)),
    (re.compile(r"electrocut", re.I), ("electrocute",)),
    (re.compile(r"same ailment|ailments?\b", re.I), ("qualquer",)),
]
# Herald of the Royal Queen e afins: o mapa marca "explode", mas sem ailment no texto; ficam como "qualquer"


@lru_cache(maxsize=1)
def average_damage_skills() -> frozenset:
    """Skills que o PoB mostra por dano por uso (o próprio PoB as trata como hit raro)."""
    from src.lab import data
    out = set()
    for f in data.data_files("Skills"):
        text = f.read_text(encoding="utf-8")
        for block in re.split(r'\nskills\["', text):
            name = re.search(r'name = "([^"]+)"', block)
            if name and "base_skill_show_average_damage_instead_of_dps" in block:
                out.add(name.group(1))
    return frozenset(out)


def _load(name: str) -> dict:
    p = MEASURED / name
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


@lru_cache(maxsize=1)
def measured() -> dict:
    """{skill: {por_uso, gemling_hit, gemling_ailment}} das medições salvas (PoB 0.5.5, L65, sem suportes)."""
    out: dict[str, dict] = {}
    rank = _load("ranking-L65.json")
    for r in rank if isinstance(rank, list) else []:
        out.setdefault(r["skill"], {})["por_uso"] = r.get("por_uso")
    for name, key, field in (("gemling2-L65.json", "gemling_hit", "por_uso"), ("gemling-ailment-L65.json", "gemling_ailment", "ailment")):
        for skill, row in _load(name).items():
            g = (row.get("ganho") or {}).get(field)
            if g is not None:
                out.setdefault(skill, {})[key] = g
    return out


def _ailments_of(item: dict) -> dict:
    """{ailment: origem} que a skill aplica: pelo tipo de dano (tag) ou pelo texto (mapa de economia)."""
    out = {}
    tags = {t.casefold() for t in item.get("tags") or []}
    if "attack" in tags and not tags & set(DAMAGE_AILMENT):
        tags.add("physical")  # ataque sem tipo de dano bate com o dano da arma, físico na base branca
    for dmg, ails in DAMAGE_AILMENT.items():
        if dmg in tags:
            for a in ails:
                out.setdefault(a, "dano " + dmg + (" (precisa de chance)" if a in NEEDS_CHANCE else ""))
    for m in item.get("mapa") or []:
        if m["recurso"] in AILMENTS and m["verbo"] == "PRODUCES":
            out[m["recurso"]] = "texto"
    if "chaos" in tags:
        out.setdefault("chaos", "dano chaos")
    return out


def spreaders(idx) -> dict:
    """{ailment: [peças]} que levam o ailment para outros inimigos, pelo mapa de economia."""
    out: dict[str, list] = {}
    for it in idx.items.values():
        texts = [m.get("texto") or "" for m in it.get("mapa") or [] if m["recurso"] == "ailment spread"]
        direct = {m["recurso"] for m in it.get("mapa") or [] if m["verbo"] == "REPLICATES" and m["recurso"] in AILMENTS}
        if not texts and not direct:
            continue
        # "Ignites inflicted by this Skill Spread" (Phantasmal Arrow): só espalha o que ela mesma aplica
        if it["grupo"] == "SKILL" and re.search(r"(?:inflicted|applied) by this skill\W+spread", " ".join(it.get("textos") or []), re.I):
            continue
        ails = set(direct)
        joined = " ".join(texts)
        for rx, names in SPREAD_HINTS:
            if rx.search(joined):
                ails.update(names)
                break
        if not ails:
            ails.add("qualquer")
        row = {"id": it["id"], "nome": it["nome"], "tipo": it["tipo"], "grupo": it["grupo"],
               "ascendencia": it.get("ascendencia"), "degrau": it.get("degrau"), "texto": (texts or [""])[0][:200]}
        for a in ails:
            if all(p["nome"] != row["nome"] for p in out.get(a, [])):
                out.setdefault(a, []).append(row)
    return out


def search(idx=None, only_hit: bool = True, limit: int = 40) -> dict:
    """Skills com as três peças: hit raro, ailment do hit e um espalhador para esse ailment. Ordem: tem espalhador,
    ganho do Gemling medido, dano por uso medido."""
    if idx is None:
        from src.lab import brainstorm
        idx = brainstorm.index()
    hits = average_damage_skills()
    meas = measured()
    spread = spreaders(idx)
    anything = spread.get("qualquer", [])
    rows = []
    for it in idx.items.values():
        if it["grupo"] != "SKILL" or it["tipo"] not in ("SKILL",):
            continue
        is_hit = it["nome"] in hits
        if only_hit and not is_hit:
            continue
        ails = _ailments_of(it)
        chain = {}
        for a, origem in ails.items():
            ps = [p for p in spread.get(a, []) if p["nome"] != it["nome"]]
            if ps:
                chain[a] = {"origem": origem, "espalhadores": ps}
        if not chain:
            continue
        m = meas.get(it["nome"], {})
        gem = max([g for g in (m.get("gemling_hit"), m.get("gemling_ailment")) if g is not None], default=None)
        rows.append({"skill": it["nome"], "id": it["id"], "hit_raro": is_hit, "ailments": ails, "cadeia": chain,
                     "por_uso": m.get("por_uso"), "gemling_ganho_pct": gem,
                     "n_espalhadores": len({p["id"] for c in chain.values() for p in c["espalhadores"]}),
                     "so_com_chance": all("chance" in c["origem"] for c in chain.values())})
    rows.sort(key=lambda r: (r["so_com_chance"], -(r["gemling_ganho_pct"] or 0), -(r["por_uso"] or 0), r["skill"]))
    return {"total": len(rows), "skills": rows[:max(1, int(limit))],
            "espalhadores": {a: [p["nome"] for p in ps] for a, ps in sorted(spread.items())},
            "genericos": [p["nome"] for p in anything],
            "condicoes": "Hit raro = o PoB mostra dano por uso; ailment pelo tipo de dano ou pelo texto; espalhador pelo "
                         "mapa de economia (texto do jogo). Ganho do Gemling e dano por uso: medições salvas do PoB 0.5.5 "
                         "(L65, gem q20, sem suportes, inimigo normal), quando existem.",
            "aviso": "Pista do texto do jogo, não prova: o PoB não modela espalhar nem explodir na morte; teste no jogo."}
