"""Seleção por nome, mecanismo e setor. Arestas de texto continuam hipóteses."""
from __future__ import annotations

from collections import defaultdict
import re

from .roles import SPECIALISTS, norm, contains

KINDS = {"SKILL": "skills", "META": "triggers", "SUPPORT": "supports", "PASSIVE": "tree",
         "NOTABLE": "tree", "ASCENDANCY_NODE": "ascendancy", "KEYSTONE": "keystones",
         "UNIQUE": "uniques", "JEWEL_UNIQUE": "jewels", "JEWEL_MOD": "jewels", "TIME_LOST": "jewels",
         "TIMELESS": "jewels", "RUNE": "augments", "SOUL_CORE": "augments", "IDOL": "augments"}
TRANSLATE = dict(inteligencia="intelligence", forca="strength", destreza="dexterity", vida="life",
                 dano="damage", veneno="poison", sangramento="bleeding", espirito="spirit",
                 anel="ring", aneis="ring", botas="boots", armadura="armour", amuleto="amulet",
                 chefe="boss", cargas="charges", lacaio="minion", lacaios="minions", escudo="shield",
                 resistencias="resistance", custo="cost", atributos="attributes", int="intelligence",
                 str="strength", dex="dexterity")
STOP = set("para com minha meu build como quero melhorar analise analisar teste testar qual melhor uma das dos por mais sem and the com ver hideout stacking".split())
SOURCE = {"PRODUCES", "UNLOCKS"}
SINK = {"CONSUMES", "READS", "REPLICATES", "CONVERTS"}
GENERIC = {"damage", "life", "mana", "enemy", "hit", "stat", "projectile", "attack", "spell"}


def keywords(query):
    return {TRANSLATE.get(w, w) for w in norm(query).split() if len(w) >= 3 and w not in STOP}


def plan(query, requested, build, catalog, limit):
    if not isinstance(requested, list) or any(not isinstance(i, str) or i not in SPECIALISTS for i in requested):
        raise ValueError("Use uma lista de IDs dos 30 especialistas.")
    if len(set(requested)) > limit:
        raise ValueError("A seleção excede o limite de especialistas.")
    if requested:
        return dict.fromkeys(requested, "seleção manual")
    q = norm(query)
    chosen = {}
    for r in SPECIALISTS.values():
        if r.matches(q):
            chosen[r.id] = "objetivo"
    if "weapon_set" in chosen and "weapon" in chosen:
        chosen.pop("weapon")
    for rec in catalog.records:
        name = norm(rec["name"])
        role = KINDS.get(rec["kind"])
        if role and len(name) >= 4 and contains(q, name):
            chosen.setdefault(role, rec["name"])
    if build:
        if not chosen:
            for k in ("skills", "supports", "defence", "resources"):
                chosen[k] = "revisão da build"
        if "skills" in chosen and build["suportes"]:
            chosen.setdefault("supports", "grupo principal")
        if "supports" in chosen:
            chosen.setdefault("skills", "compatibilidade do grupo")
        if "skills" in chosen and build.get("concedida_por"):
            chosen.setdefault("uniques", "origem da skill no equipamento")
        if "weapon_set" in chosen:
            chosen.setdefault("weapon", "armas de cada conjunto")
            chosen.setdefault("tree", "passivas por conjunto")
    if not requested and "attributes" in chosen and contains(q, "stacking"):
        for k in ("uniques", "tree", "ring", "amulet"):
            chosen.setdefault(k, "escalonamento por atributo")
    if not chosen:
        chosen["skills"] = "procurar a mecânica na base"
    return dict(list(chosen.items())[:limit])


def index(catalog):
    edges = defaultdict(list)
    for e in catalog.edges:
        edges[e["i"]].append(e)
    return edges


def inspect(role, query, build, catalog, edges, wanted=""):
    words = keywords(query)
    kit = build.get("equipamento", {}).get(role.id, [])
    names = [r["nome"] for r in kit]
    if role.id == "uniques":
        names = build.get("unicos", [])
    elif role.id == "supports":
        names = build.get("suportes", [])
    elif role.id == "augments":
        names = build.get("encaixes", [])
    elif role.id == "skills":
        names = [build.get("skill", "")]
    exact = {norm(n) for n in names if n}
    exact.update(norm(n) for n in build.get("alocadas", {}).get(role.id, []))
    equipped = {("SKILL", norm(build.get("skill") or ""))}
    for kind, key in (("SUPPORT", "suportes"), ("UNIQUE", "unicos")):
        equipped.update((kind, norm(n)) for n in build.get(key, []))
    for key, nodes in build.get("alocadas", {}).items():
        equipped.update((k, norm(n)) for k, v in KINDS.items() if v == key for n in nodes)
    grants = {norm(g["item"]): g["linha"] for g in build.get("concedida_por", [])}
    asc = norm(build.get("ascendencia") or "")
    q = norm(query)
    ranked = []
    for i, rec in enumerate(catalog.records):
        kind, name = rec["kind"], norm(rec["name"])
        if role.kinds and kind not in role.kinds.split():
            continue
        owner = norm(" ".join([rec.get("owner") or "", *rec.get("tags", [])]))
        if role.slots and name not in exact and not role.accepts(kind, owner, ""):
            continue
        if role.id == "ascendancy" and asc and norm(rec.get("ascendancy")) != asc:
            continue
        named = len(name) >= 4 and contains(q, name)
        present = (kind, name) in equipped
        if build and not wanted and (role.focus or exact) and not (named or present or name in exact):
            continue
        if build and not wanted and role.id in ("tree", "ascendancy", "keystones") and not (named or name in exact):
            continue
        for line in rec["lines"]:
            origin = rec.get("source") or "RePoE"
            if line.startswith("Version:"):
                continue
            if name in grants and line.startswith("Grants Skill:"):
                line = grants[name]
                origin = "XML"
            plain = norm(line)
            if role.focus and not role.accepts(kind, owner, plain):
                continue
            links = [(e["resource"], e["verb"]) for e in edges[i] if e["text"] == line
                     and e["verb"] in SOURCE | SINK]
            hit = len(words.intersection((name + " " + plain).split()))
            match = any(res == wanted for res, _ in links)
            if wanted and not match:
                continue
            if not (match or named or hit or name in exact or present or
                    (role.slots and not build and role.matches(q)) or
                    (asc and role.id == "ascendancy") or (not words and role.focus)):
                continue
            rank = (named, origin == "XML", name in exact, present, hit, bool(links))
            ranked.append((rank, dict(id=rec["id"], nome=rec["name"], tipo=kind, linha=line[:360],
                                      origem=origin, elos=links[:6])))
    seen = set()
    out = []
    for _, row in sorted(ranked, key=lambda pair: pair[0], reverse=True):
        if row["nome"] in seen:
            continue
        seen.add(row["nome"])
        out.append(row)
        if len(out) == 4:
            break
    return out


def request_peer(rows, catalog, called, query="", build=None):
    """Uma solicitação baseada numa linha com recurso e verbo complementar."""
    for r in rows:
        if build and r["nome"] != build["skill"] and not contains(norm(query), norm(r["nome"])):
            continue
        for resource, verb in r["elos"]:
            if resource in GENERIC:
                continue
            need = SINK if verb in SOURCE else SOURCE
            for e in catalog.edges:
                if e["resource"] != resource or e["verb"] not in need:
                    continue
                rec = catalog.records[e["i"]]
                peer = KINDS.get(rec["kind"])
                if peer and peer not in called and rec["id"] != r["id"]:
                    return peer, resource
    return None


def connect(reports):
    pairs = []
    seen = set()
    for agent, report in reports.items():
        for a in report["evidencias"]:
            for resource, verb in a["elos"]:
                if verb not in SOURCE or resource in GENERIC:
                    continue
                for other, result in reports.items():
                    if other == agent:
                        continue
                    for b in result["evidencias"]:
                        key = (resource, a["id"], b["id"])
                        if a["id"] == b["id"] or key in seen:
                            continue
                        if any(res == resource and v in SINK for res, v in b["elos"]):
                            seen.add(key)
                            pairs.append({"recurso": resource, "de": a["nome"], "para": b["nome"],
                                          "linhas": [a["linha"], b["linha"]], "agentes": [agent, other]})
                            if len(pairs) == 4:
                                return pairs
    return pairs


def improvements(measurement):
    stats = measurement.get("original", {})
    tips = []
    for key, label in (("Fire", "fogo"), ("Cold", "frio"), ("Lightning", "raio"), ("Chaos", "caos")):
        gap = stats.get(f"Missing{key}Resist")
        if gap is not None and gap > 0:
            tips.append(f"Resistência a {label} · faltam {gap:g} pontos percentuais para o limite calculado pelo PoB.")
    if "SpiritUnreserved" in stats and stats["SpiritUnreserved"] < 0:
        tips.append(f"Libere {-stats['SpiritUnreserved']:g} de Spirit para cobrir a reserva.")
    before = stats.get("TotalDPS")
    after = measurement.get("sem_suporte", {}).get("TotalDPS")
    if before and after is not None and before > 0 and before != after:
        change = (after / before - 1) * 100
        tips.append(f"Sem {measurement['retirado']}, o TotalDPS varia {change:+.1f}% neste grupo. "
                    "Compare com um substituto no mesmo encaixe antes de trocar.")
    return tips


def review(reports, pairs, measurement):
    alerts = []
    if not pairs:
        alerts.append("Sem elo produtor–consumidor demonstrado nas linhas selecionadas.")
    for key, report in reports.items():
        if not report["evidencias"]:
            alerts.append(f"{key} sem evidência textual suficiente.")
        for row in report["evidencias"]:
            if re.search(r"\b(cannot|only|unless|maximum of|up to|instead)\b", row["linha"], re.I):
                alerts.append(f'{row["nome"]} · {row["linha"]}')
                break
    stats = measurement.get("original", {})
    if "SpiritUnreserved" in stats and stats["SpiritUnreserved"] < 0:
        alerts.append("Reserva de Spirit excedida.")
    if "retirado" in measurement and not measurement.get("delta"):
        alerts.append("Sem variação observada. Confirme se o PoB modela o efeito e se a condição estava ativa.")
    if not measurement:
        alerts.append("Sem medição no PoB. As interações são hipóteses.")
    return list(dict.fromkeys(alerts))
