"""Orquestração da equipe. A interface e o MCP nunca iniciam uma CLI de IA."""
from __future__ import annotations

import subprocess

from src import economy
from . import build as builds, evidence, memory, model
from .roles import ROLES, SPECIALISTS, TEAM, contains, norm


def roster():
    return [{"numero": i, "id": r.id, "nome": r.name, "tarefa": r.task,
             "especialista": r.id in SPECIALISTS} for i, r in enumerate(ROLES, 1)]


def run(p, *, provider=None, budget=6, catalog=None, db=None, infer=model.ask, measure=builds.measure):
    op = p.get("op", "listar")
    if op == "listar":
        return {"agentes": roster()}
    if op not in ("planejar", "analisar", "memoria"):
        raise ValueError("Use listar, planejar, analisar ou memoria.")
    if "ia" in p or "provider" in p:
        raise ValueError("IA disponível somente pela CLI com --ia.")
    query = str(p.get("objetivo") or "").strip()
    if len(query) > 500 or (not query and op != "memoria"):
        raise ValueError("Escreva um objetivo de até 500 caracteres.")
    limit = p.get("limite", 6)
    if type(limit) is not int or not 1 <= limit <= 30:
        raise ValueError("Use de 1 a 30 especialistas.")
    if type(budget) is not int or not 1 <= budget <= 33:
        raise ValueError("Use de 1 a 33 chamadas de IA.")
    xml = p.get("xml") or ""
    if xml and p.get("atual"):
        raise ValueError("Escolha uma fonte por vez, XML ou build atual do Finder.")
    source = "XML selecionado" if xml else "catálogo"
    current = any(contains(norm(query), t) for t in ("minha build", "build atual", "meu personagem"))
    if not xml and op != "memoria" and (p.get("atual") or current):
        from src import pob_bridge
        try:
            xml = pob_bridge.load_current_xml()
        except ValueError as exc:
            raise ValueError(f"{exc} No Hideout, use Calculator → Export → Download XML e selecione o arquivo em Equipe.") from exc
        source = "build atual do Finder"
    remove = str(p.get("sem_suporte") or "").strip()
    if remove and not xml:
        raise ValueError("Envie o XML para testar a retirada do suporte.")
    build, root, _ = builds.parse(xml) if xml else ({}, None, [])
    scope = build.get("id", "")
    catalog = catalog or economy.current_map()
    ver = memory.version(catalog)
    db = db or memory.Memory()
    terms = evidence.keywords(query)
    if op == "memoria":
        return {"versao": ver, "memoria": db.recall(ver, scope, terms, history=True, limit=30)}
    planned = evidence.plan(query, p.get("agentes", []), build, catalog, limit)
    result = {"objetivo": query, "versao": ver, "build": build, "plano": planned, "fonte": source,
              "limite": limit, "ativados": ["orchestrator"], "avisos": []}
    if op == "planejar":
        return result

    # A memória da build exata e a memória geral entram em todos os pareceres.
    terms.update(evidence.keywords(build.get("skill", "")))
    recalled = db.recall(ver, scope, terms, limit=6) if terms else []
    result["memoria"] = recalled
    result["chamadas_ia"] = 0
    result["pareceres"] = {}
    reports, wanted, rows = {}, {}, []
    edges = evidence.index(catalog)
    ai_available = bool(provider)

    def consult(agent, data):
        nonlocal ai_available
        if not ai_available or result["chamadas_ia"] >= budget:
            return None
        result["chamadas_ia"] += 1
        packet = {"objetivo": query, "versao": ver, "evidencia": data,
                  "memoria": recalled[:3],
                  "time": list(planned), "pareceres": result["pareceres"]}
        try:
            answer = infer(provider, TEAM[agent], packet)
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
            ai_available = False
            result["avisos"].append(f"IA indisponível em {agent} ({type(exc).__name__}). Continuando localmente.")
            return None
        result["pareceres"][agent] = answer["parecer"]
        rows.append((agent, "hipótese", {"parecer": answer["parecer"]}))
        return answer

    def work():
        while len(reports) < len(planned):
            agent = next(k for k in planned if k not in reports)
            role = SPECIALISTS[agent]
            if xml and "alocadas" not in build and agent in ("tree", "ascendancy", "keystones"):
                build["alocadas"] = builds.tree_context(root, build)
            result["ativados"].append(agent)
            hits = evidence.inspect(role, query, build, catalog, edges, wanted.get(agent))
            report = {"tarefa": role.task, "contexto": builds.context(build, role), "evidencias": hits}
            reports[agent] = report
            if hits:
                rows.append((agent, "texto", {"evidencias": hits}))
            answer = consult(agent, report)
            if len(planned) >= limit:
                continue
            if answer and answer["solicitar"] in SPECIALISTS and answer["solicitar"] not in planned:
                planned[answer["solicitar"]] = f'{agent} pediu · {answer["motivo"][:180]}'
            elif not p.get("agentes") and agent not in wanted and len(wanted) < 2:
                peer = evidence.request_peer(hits, catalog, planned, query, build)
                if peer:
                    key, resource = peer
                    planned[key] = f"{agent} pediu · {resource}"
                    wanted[key] = resource

    work()
    result["especialistas"] = reports
    if len(reports) > 1:
        result["ativados"].append("connector")
        answer = consult("connector", {k: v["evidencias"][:2] for k, v in reports.items()})
        if answer and answer["solicitar"] in SPECIALISTS and len(planned) < limit:
            planned.setdefault(answer["solicitar"], "connector pediu · " + answer["motivo"][:180])
            work()
    pairs = evidence.connect(reports)
    if "skills" in reports and "uniques" in reports:
        for grant in build.get("concedida_por", []):
            if grant["item"] in build["unicos"]:
                pairs.insert(0, {"recurso": "skill concedida", "de": grant["item"], "para": build["skill"],
                                 "linhas": [grant["linha"]], "agentes": ["uniques", "skills"], "origem": "XML"})
    result["cadeias"] = pairs
    for pair in pairs:
        rows.append(("connector", "texto" if pair.get("origem") == "XML" else "hipótese", pair))

    measurement = {}
    if xml or pairs:
        result["ativados"].append("engineer")
        proposal = {"controle": build.get("skill") or (pairs[0]["para"] if pairs else ""),
                    "variante": f"retirar {remove}" if remove else "medir original" if xml else "adicionar " + pairs[0]["de"],
                    "grupo": build.get("grupo"), "parte": build.get("parte")}
        result["experimento"] = proposal
        consult("engineer", {"experimento": proposal, "cadeias": pairs})
    if xml:
        result["ativados"].append("pob")
        try:
            measurement = measure(xml, remove)
        except ValueError:
            raise
        except Exception as exc:
            result["avisos"].append(f"PoB indisponível ({type(exc).__name__}). Resultado sem validação numérica.")
        if measurement:
            rows.append(("pob", "medido no PoB", {"experimento": proposal, "medida": measurement}))
    result["pob"] = measurement
    result["melhorias"] = evidence.improvements(measurement)
    for key, fields in {"attributes": ("Str", "Dex", "Int"),
                        "defence": ("Life", "EnergyShield", "Armour", "Evasion", "TotalEHP",
                                    "FireResist", "ColdResist", "LightningResist", "ChaosResist"),
                        "damage": ("TotalDPS", "AverageDamage", "CombinedDPS", "TotalDot"),
                        "resources": ("Life", "Mana", "ManaCost"), "spirit": ("SpiritUnreserved",)}.items():
        if key in reports and measurement:
            reports[key]["contexto"]["PoB"] = {k: v for k, v in measurement["original"].items() if k in fields}
    result["ativados"].append("skeptic")
    result["ressalvas"] = evidence.review(reports, pairs, measurement)
    consult("skeptic", {"cadeias": pairs, "pob": measurement, "ressalvas": result["ressalvas"]})
    if rows:
        rows.append(("skeptic", "ressalvas", {"ressalvas": result["ressalvas"]}))
    result["gravados"] = db.save(ver, scope, query, rows) if rows else 0
    return result
