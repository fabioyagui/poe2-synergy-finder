from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

SERVER_NAME = "poe2-synergy-finder"
SERVER_VERSION = "0.19.5"
MCP_VERSION = "2025-06-18"
SUPPORTED_MCP_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"]
ACTIVE_TOOL: str | None = None

# The MCP process never opens the internet. It only talks to the running Finder.
DEFAULT_PORTS = range(8777, 8787)
ENV_URL = "SYNERGY_FINDER_URL"

LOG_PATH = Path(__file__).resolve().parent / "data" / "mcp" / "handshake.log"

def _log(direction: str, payload: Any) -> None:
    """Diagnostic file only; stdout remains protocol-only."""
    try:
        LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        line = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        with LOG_PATH.open("a", encoding="utf-8") as fh:
            fh.write(f"{direction} {line}\n")
    except Exception:
        pass



class FinderError(RuntimeError):
    pass


def _configure_mcp_utf8() -> None:
    for name in ("stdin", "stdout", "stderr"):
        stream=getattr(sys,name,None)
        configure=getattr(stream,"reconfigure",None)
        if configure is not None:
            options={"encoding":"utf-8","errors":"strict"}
            if name != "stdin":
                options.update(newline="\n",write_through=True)
            if name == "stderr":
                options["errors"]="backslashreplace"
            configure(**options)


def _stderr(message: str) -> None:
    text="[synergy-mcp] "+str(message)+"\n"
    binary=getattr(sys.stderr,"buffer",None)
    if binary is not None:
        binary.write(text.encode("utf-8",errors="backslashreplace"));binary.flush()
    else:
        sys.stderr.write(text);sys.stderr.flush()


def _json_line(payload: dict) -> None:
    text=json.dumps(payload,ensure_ascii=True,allow_nan=False,separators=(",",":"))+"\n"
    binary=getattr(sys.stdout,"buffer",None)
    if binary is not None:
        binary.write(text.encode("utf-8"));binary.flush()
    else:
        sys.stdout.write(text);sys.stdout.flush()


def _request(url: str, path: str, body: dict | None = None) -> Any:
    full = url.rstrip("/") + path
    headers = {"Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers.update({
            "Content-Type": "application/json",
            "Origin": url.rstrip("/"),
            "X-Local-App": "poe2-explorer",
        })
    req = urllib.request.Request(full, data=data, headers=headers)
    try:
        # 600 s: lab usage sem cache leva minutos.
        with urllib.request.urlopen(req, timeout=600) as response:
            raw = response.read()
    except urllib.error.HTTPError as exc:
        try:
            payload = json.loads(exc.read().decode("utf-8", "replace"))
            message = payload.get("error") or str(payload)
        except Exception:
            message = str(exc)
        raise FinderError(f"Finder respondeu HTTP {exc.code}: {message}") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise FinderError(f"Não consegui falar com o Finder em {url}: {exc}") from exc
    try:
        payload = json.loads(raw.decode("utf-8"))
    except Exception as exc:
        raise FinderError("Finder retornou uma resposta que não é JSON.") from exc
    if isinstance(payload, dict) and payload.get("error"):
        raise FinderError(str(payload["error"]))
    return payload


GAME = "poe2"


def is_poe2_finder(status: Any) -> bool:
    """O Finder do PoE 1 usa as mesmas portas (8777+) e a mesma API; só o campo `game` separa os dois."""
    return isinstance(status, dict) and bool(status.get("app_version")) and status.get("game") == GAME


def discover_url() -> str:
    configured=os.environ.get(ENV_URL,"").strip().rstrip("/")
    if configured:
        status=_request(configured,"/api/status")
        if is_poe2_finder(status):
            return configured
        raise FinderError(f"SYNERGY_FINDER_URL não aponta para um PoE2 Synergy Finder: {configured}")
    found=[];other=[]
    for port in DEFAULT_PORTS:
        url=f"http://127.0.0.1:{port}"
        try:
            status=_request(url,"/api/status")
        except FinderError:
            continue
        if is_poe2_finder(status):
            found.append((url,str(status.get("app_version"))))
        elif isinstance(status,dict) and status.get("app_version"):
            other.append(url)
    if len(found)==1:
        return found[0][0]
    if len(found)>1:
        detail=", ".join(f"{url} (v{version})" for url,version in found)
        raise FinderError("Há várias instâncias do Synergy Finder abertas: "+detail+". Feche as instâncias antigas e deixe apenas a que contém a build atual. O MCP não escolherá uma build silenciosamente.")
    extra=(" Há um Finder de outro jogo (PoE 1 ou versão antiga) em "+", ".join(other)+"; ele foi ignorado.") if other else ""
    raise FinderError(
        "PoE2 Synergy Finder não está aberto. Inicie START_POE2_SYNERGY_FINDER.bat "
        "e mantenha a janela aberta antes de usar as ferramentas no Codex."+extra
    )


def get(path: str) -> Any:
    return _request(discover_url(), path)


def post(path: str, body: dict | None = None) -> Any:
    return _request(discover_url(), path, body or {})


def _short_text(value: Any, limit: int = 240) -> str:
    text = "" if value is None else str(value)
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _compact_build(data: dict) -> dict:
    skills = []
    for group in data.get("skills") or []:
        if not isinstance(group, dict):
            continue
        gems = []
        for gem in group.get("gems") or []:
            if isinstance(gem, dict):
                gems.append(gem.get("name") or gem.get("gem_name") or gem.get("skillId") or "?")
            else:
                gems.append(str(gem))
        skills.append({
            "label": group.get("label") or group.get("name"),
            "enabled": group.get("enabled", True),
            "gems": gems[:8],
        })
    items = data.get("items") or {}
    item_rows = []
    if isinstance(items, dict):
        source = items.get("equipped") or items.get("items") or []
        if isinstance(source, dict):
            source = list(source.values())
        for item in source or []:
            if isinstance(item, dict):
                item_rows.append({
                    "slot": item.get("slot") or item.get("slotName"),
                    "name": item.get("name") or item.get("base") or item.get("typeLine"),
                })
    tree = data.get("tree") or {}
    return {
        "level": data.get("level"),
        "class": data.get("class_name") or data.get("class"),
        "ascendancy": data.get("ascendancy"),
        "main_skill": data.get("main_skill"),
        "source": data.get("source") or data.get("source_type"),
        "skills": skills[:20],
        "items": item_rows[:20],
        "tree": {
            "allocated_nodes": tree.get("allocated_nodes"),
            "tree_version": tree.get("tree_version"),
            "specialisations": {
                str(k): len(v or [])
                for k, v in (tree.get("specialisations") or {}).items()
            } if isinstance(tree.get("specialisations"), dict) else {},
        },
    }


def _visual() -> dict:
    return post("/api/workbench/visual", {})


def _find_group(visual: dict, skill: str | None = None) -> tuple[int, int, str]:
    groups = visual.get("groups") or []
    wanted = (skill or "").casefold().strip()
    candidates = []
    for group in groups:
        if not isinstance(group, dict):
            continue
        for effect in group.get("effects") or []:
            if not isinstance(effect, dict):
                continue
            name = str(effect.get("name") or group.get("label") or "")
            candidates.append((int(group.get("index") or 0), int(effect.get("index") or 0), name))
    candidates = [x for x in candidates if x[0] > 0 and x[1] > 0]
    if not candidates:
        raise FinderError("O PoB não retornou nenhuma skill selecionável.")
    if wanted:
        exact = next((x for x in candidates if x[2].casefold() == wanted), None)
        if exact:
            return exact
        partial = next((x for x in candidates if wanted in x[2].casefold()), None)
        if partial:
            return partial
        names = ", ".join(x[2] for x in candidates[:20])
        raise FinderError(f"Skill '{skill}' não encontrada. Algumas disponíveis: {names}")
    return candidates[0]


def _metric_subset(metrics: list[dict], keys: list[str] | None, limit: int = 18) -> list[dict]:
    rows = [m for m in metrics if isinstance(m, dict)]
    if keys:
        wanted = {str(k).casefold() for k in keys}
        rows = [
            m for m in rows
            if str(m.get("key", "")).casefold() in wanted
            or str(m.get("label", "")).casefold() in wanted
        ]
    compact = []
    for m in rows[:limit]:
        compact.append({
            "key": m.get("key"),
            "label": m.get("label"),
            "value": m.get("value"),
            "unit": m.get("unit"),
            "category": m.get("category"),
            "breakdown": bool(m.get("breakdown_available")),
            "sources": bool(m.get("modifiers_available")),
        })
    return compact


def tool_build_summary(args: dict) -> dict:
    current = get("/api/pob/current")
    if not current or current.get("imported") is False:
        raise FinderError("Nenhuma build está carregada no Finder.")
    return _compact_build(current)


def tool_calcs(args: dict) -> dict:
    actor = args.get("actor", "player")
    if actor not in {"player", "minion"}:
        raise FinderError("actor deve ser player ou minion.")
    buff_mode = args.get("buff_mode", "EFFECTIVE")
    if buff_mode not in {"UNBUFFED", "BUFFED", "COMBAT", "EFFECTIVE"}:
        raise FinderError("buff_mode inválido.")
    limit = max(1, min(20, int(args.get("limit") or 18)))
    visual = _visual()
    group, active, name = _find_group(visual, args.get("skill"))
    body = {
        "build_hash": visual.get("build_hash"),
        "group_index": group,
        "active_index": active,
        "actor": actor,
        "buff_mode": buff_mode,
    }
    result = post("/api/workbench/calcs", body)
    keys = args.get("metrics")
    if keys is not None and not isinstance(keys, list):
        raise FinderError("metrics precisa ser uma lista de nomes de métricas.")
    return {
        "skill": result.get("skill") or {"name": name, "group_index": group, "active_index": active},
        "selection": result.get("selection"),
        "metrics": _metric_subset(result.get("metrics") or [], keys, limit),
        "accuracy_note": result.get("accuracy_note"),
        "build_hash": result.get("build_hash"),
    }


def tool_search_passives(args: dict) -> dict:
    visual = _visual()
    query = str(args.get("query") or "").casefold().strip()
    allocated = args.get("allocated")
    max_points = max(1, min(99, int(args.get("max_distance") or 99)))
    limit = max(1, min(30, int(args.get("limit") or 12)))
    rows = []
    for node in visual.get("nodes") or []:
        if not isinstance(node, dict):
            continue
        if allocated is not None and bool(node.get("allocated")) != bool(allocated):
            continue
        dist = node.get("path_distance")
        if isinstance(dist, (int, float)) and dist > max_points:
            continue
        blob = " ".join([
            str(node.get("name") or ""),
            str(node.get("id") or ""),
            " ".join(str(x) for x in node.get("stats") or []),
        ]).casefold()
        if query and query not in blob:
            continue
        rows.append({
            "id": node.get("id"),
            "name": node.get("name"),
            "kind": node.get("kind"),
            "allocated": bool(node.get("allocated")),
            "path_distance": node.get("path_distance"),
            "editable": bool(node.get("editable", True)),
            "blocked_reason": node.get("blocked_reason"),
            "stats": [_short_text(x, 180) for x in (node.get("stats") or [])[:6]],
        })
        if len(rows) >= limit:
            break
    return {
        "query": args.get("query") or "",
        "results": rows,
        "returned": len(rows),
        "note": "path_distance vem do PoB; não é um score de poder.",
    }


def tool_tree_suggestions(args: dict) -> dict:
    allowed_metrics = {"CombinedDPS","IgniteDPS","Life","EnergyShield","Armour","Evasion","Mana","ManaRegen","AreaOfEffectMod","AreaOfEffectRadiusMetres","Duration","Cooldown","ManaCost"}
    metric = args.get("metric", "Life")
    if metric not in allowed_metrics:
        raise FinderError("metric inválida para suggest_tree_paths.")
    visual = _visual()
    group, active, skill_name = _find_group(visual, args.get("skill"))
    body = {
        "build_hash": visual.get("build_hash"),
        "fingerprint": visual.get("fingerprint"),
        "group_index": group,
        "active_index": active,
        "metric": metric,
        "max_points": max(1, min(5, int(args.get("max_points") or 2))),
        "limit": max(1, min(12, int(args.get("limit") or 8))),
        "query": str(args.get("query") or "")[:100],
    }
    result = post("/api/workbench/suggestions", body)
    rows = []
    for row in (result.get("rows") or [])[: body["limit"]]:
        plan = row.get("plan") or {}
        target = plan.get("target") or {}
        rows.append({
            "node_id": row.get("node_id"),
            "name": target.get("name"),
            "cost": abs(plan.get("total_delta") or 0),
            "action": plan.get("action"),
            "before": row.get("before"),
            "after": row.get("after"),
            "delta": row.get("delta"),
            "per_point": row.get("per_point"),
            "path_nodes": [
                {"id": n.get("id"), "name": n.get("name")}
                for n in (plan.get("changes") or [])[:8]
            ],
        })
    return {
        "skill": skill_name,
        "metric": result.get("metric") or body["metric"],
        "eligible": result.get("eligible"),
        "evaluated": result.get("evaluated"),
        "rows": rows,
        "point_budget_verified": bool(result.get("point_budget_verified")),
        "numeric_check_passed": bool(result.get("numeric_check_passed", True)),
        "note": "Amostra local de caminhos próximos; não é otimizador global da árvore.",
    }


def tool_preview_tree_change(args: dict) -> dict:
    mode = args.get("mode", "path")
    if mode not in {"path", "isolated"}:
        raise FinderError("mode deve ser path ou isolated.")
    visual = _visual()
    body = {
        "node_id": int(args["node_id"]),
        "mode": mode,
        "build_hash": visual.get("build_hash"),
    }
    plan = post("/api/tree-sim/preview", body)
    return {
        "target": plan.get("target"),
        "action": plan.get("action"),
        "mode": plan.get("mode"),
        "cost": abs(plan.get("total_delta") or 0),
        "ordinary_delta": plan.get("ordinary_delta"),
        "ascendancy_delta": plan.get("ascendancy_delta"),
        "isolated_hypothesis": bool(plan.get("isolated_hypothesis")),
        "point_budget_verified": bool(plan.get("point_budget_verified")),
        "changes": [
            {"id": n.get("id"), "name": n.get("name"), "stats": (n.get("stats") or [])[:4]}
            for n in (plan.get("changes") or [])[:15]
        ],
        "fingerprint": plan.get("fingerprint"),
        "build_hash": plan.get("build_hash"),
    }


def tool_compare_tree_change(args: dict) -> dict:
    mode = args.get("mode", "path")
    if mode not in {"path", "isolated"}:
        raise FinderError("mode deve ser path ou isolated.")
    visual = _visual()
    group, active, skill_name = _find_group(visual, args.get("skill"))
    preview = post("/api/tree-sim/preview", {
        "node_id": int(args["node_id"]),
        "mode": mode,
        "build_hash": visual.get("build_hash"),
    })
    result = post("/api/tree-sim/compare", {
        "node_id": int(args["node_id"]),
        "mode": mode,
        "build_hash": visual.get("build_hash"),
        "fingerprint": preview.get("fingerprint"),
        "group_index": group,
        "active_index": active,
    })
    changed = []
    keys = args.get("metrics")
    wanted = {str(k).casefold() for k in keys} if isinstance(keys, list) else None
    for row in result.get("metrics") or []:
        if not row.get("changed"):
            continue
        if wanted and str(row.get("key", "")).casefold() not in wanted and str(row.get("label", "")).casefold() not in wanted:
            continue
        changed.append({
            "key": row.get("key"),
            "label": row.get("label"),
            "before": row.get("before"),
            "after": row.get("after"),
            "delta": row.get("delta"),
            "pct": row.get("pct"),
            "comparable": row.get("comparable"),
        })
        if len(changed) >= 20:
            break
    plan = result.get("plan") or {}
    return {
        "skill": skill_name,
        "target": plan.get("target"),
        "action": plan.get("action"),
        "cost": abs(plan.get("total_delta") or 0),
        "changed_metrics": changed,
        "numeric_check_passed": bool(result.get("numeric_check_passed")),
        "original_restored": bool(result.get("original_restored")),
        "point_budget_verified": bool(result.get("point_budget_verified")),
    }


def tool_search_catalog(args: dict) -> dict:
    scope = args.get("scope", "all")
    if scope not in {"supports", "passives", "ascendancies", "all"}:
        raise FinderError("scope inválido.")
    mode = args.get("mode", "all")
    if mode not in {"match", "all", "unknown", "incompatible"}:
        raise FinderError("mode inválido.")
    params = {
        "q": str(args.get("query") or ""),
        "scope": scope,
        "mode": mode,
        "limit": str(max(1, min(30, int(args.get("limit") or 12)))),
        "offset": "0",
    }
    if args.get("kind"):
        params["kind"] = str(args["kind"])
    path = "/api/explore?" + urllib.parse.urlencode(params)
    data = get(path)
    rows = []
    for row in data.get("results") or []:
        rows.append({
            "id": row.get("id"),
            "name": row.get("name"),
            "kind": row.get("kind"),
            "attribute": row.get("attribute"),
            "tags": (row.get("tags") or [])[:10],
            "summary": _short_text(row.get("summary"), 280),
            "compatibility": row.get("compatibility"),
        })
    return {"total": data.get("total"), "results": rows}


def tool_synergies(args: dict) -> dict:
    params = {
        "q": str(args.get("mechanic") or ""),
        "limit": str(max(1, min(12, int(args.get("limit") or 8)))),
        "include_incompatible": "1" if args.get("include_incompatible") else "0",
    }
    path = "/api/interactions?" + urllib.parse.urlencode(params)
    data = get(path)
    groups = []
    for group in data.get("groups") or []:
        groups.append({
            "name": group.get("name"),
            "count": group.get("count"),
            "results": [
                {
                    "id": r.get("id"),
                    "name": r.get("name"),
                    "kind": r.get("kind"),
                    "compatibility": r.get("compatibility"),
                    "evidence": [
                        {
                            "relation": e.get("relation"),
                            "label": e.get("label"),
                            "condition": e.get("condition"),
                        }
                        for e in (r.get("evidence") or [])[:3]
                    ],
                }
                for r in (group.get("results") or [])[:5]
            ],
        })
    paths = []
    for p in (data.get("paths") or [])[:8]:
        paths.append({
            "a": (p.get("a") or {}).get("name"),
            "b": (p.get("b") or {}).get("name"),
            "kind": p.get("kind"),
            "warnings": (p.get("warnings") or [])[:4],
        })
    return {
        "topic": data.get("topic"),
        "entity_count": data.get("entity_count"),
        "groups": groups,
        "candidate_paths": paths,
        "message": data.get("message"),
    }


def _economy(path: str, args: dict, lists=(), flags=(), numbers=None) -> dict:
    params = {}
    for key, value in args.items():
        if value in (None, "", []):
            continue
        if key in lists:
            params[key] = ",".join(str(x) for x in (value if isinstance(value, list) else [value]))
        elif key in flags:
            params[key] = "1" if value else "0"
        elif numbers and key in numbers:
            low, high = numbers[key]
            params[key] = str(max(low, min(high, int(value))))
        else:
            params[key] = str(value)
    return get("/api/economy/" + path + ("?" + urllib.parse.urlencode(params) if params else ""))


def tool_economy_status(args: dict) -> dict:
    return _economy("status", {})


def tool_economy_anchors(args: dict) -> dict:
    data = _economy("anchors", args, lists=("kinds",), flags=("include_plain_reads", "include_universal"),
                    numbers={"limit": (1, 60)})
    for row in data.get("results") or []:
        row["text"] = _short_text(row.get("text"), 260)
    return data


def tool_economy_resource(args: dict) -> dict:
    data = _economy("resource", args, lists=("verbs", "kinds"), numbers={"limit_per_verb": (1, 40)})
    for group in (data.get("by_verb") or {}).values():
        for row in group.get("edges") or []:
            row["text"] = _short_text(row.get("text"), 260)
    return data


def tool_economy_lookup(args: dict) -> dict:
    return _economy("lookup", args, lists=("kinds",), numbers={"limit": (1, 30)})


def tool_economy_pairs(args: dict) -> dict:
    data = _economy("pairs", args, lists=("kinds",), numbers={"limit": (1, 40)})
    for row in data.get("results") or []:
        row["anchor"]["text"] = _short_text(row["anchor"].get("text"), 260)
        for p in row.get("producers") or []:
            p["text"] = _short_text(p.get("text"), 200)
    return data


def tool_verify_anchor(args: dict) -> dict:
    params = {"skill": str(args.get("skill") or ""), "level": str(max(1, min(100, int(args.get("level") or 14))))}
    if args.get("family"):
        params["family"] = str(args["family"])
    return get("/api/lab/verify-anchor?" + urllib.parse.urlencode(params))


LAB_ACTIONS = {"equipe", "open", "status", "close", "add_skill", "equip", "config", "config_options", "allocate", "select",
               "stats", "tree_search", "gear_search", "export", "stages", "judge", "hypothesis", "patch_diff",
               "usage", "amplifier_scan", "brainstorm"}


def tool_lab(args: dict) -> dict:
    action = str(args.get("action") or "").strip()
    if action not in LAB_ACTIONS:
        raise FinderError(f"action inválida: {action!r}. Use uma de: {', '.join(sorted(LAB_ACTIONS))}.")
    params = args.get("params")
    return post("/api/lab/" + action, params if isinstance(params, dict) else {})


FARM_ACTIONS = {"ligas", "historico", "janelas", "recorrentes", "valorizacao", "altas", "compras", "retrato",
                "sinais", "ranking_saidas", "sessao", "sessoes", "mecanicas", "estrategias", "estrategia_salvar",
                "estrategia_apagar", "atlas"}


def tool_farm(args: dict) -> dict:
    action = str(args.get("action") or "").strip()
    if action not in FARM_ACTIONS:
        raise FinderError(f"action inválida: {action!r}. Use uma de: {', '.join(sorted(FARM_ACTIONS))}.")
    params = args.get("params")
    return post("/api/farm/" + action, params if isinstance(params, dict) else {})


def tool_judge_build(args: dict) -> dict:
    path = str(args.get("path") or "").strip()
    if not path:
        raise FinderError("path obrigatório: pasta de etapas (ex.: spiritwalker-desbalanceada) ou XML do PoB.")
    params = {"path": path}
    if args.get("trilha"):
        params["trilha"] = str(args["trilha"])
    return post("/api/lab/judge", params)


def tool_inspect_entity(args: dict) -> dict:
    eid = str(args.get("id") or "").strip()
    if not eid:
        raise FinderError("id obrigatório.")
    data = get("/api/entity?" + urllib.parse.urlencode({"id": eid}))
    return {
        "id": data.get("id"),
        "name": data.get("name"),
        "kind": data.get("kind"),
        "summary": data.get("summary"),
        "tags": data.get("tags"),
        "texts": [
            _short_text(x.get("text") if isinstance(x, dict) else x, 300)
            for x in (data.get("texts") or [])[:12]
        ],
        "links": [
            {
                "relation": x.get("relation"),
                "label": x.get("label"),
                "condition": x.get("condition"),
                "evidence": _short_text(x.get("evidence"), 240),
            }
            for x in (data.get("links") or [])[:20]
        ],
        "stats": [
            {"id": x.get("id"), "value": x.get("value")}
            for x in (data.get("stats") or [])[:20]
        ],
    }


TOOLS = {
    "get_current_build": {
        "description": "Retorna um resumo compacto da build atualmente carregada no PoE2 Synergy Finder. Use primeiro para entender classe, ascendência, skills e quantidade de pontos sem enviar o XML inteiro.",
        "schema": {"type": "object", "properties": {}, "additionalProperties": False},
        "call": tool_build_summary,
    },
    "get_calcs": {
        "description": "Lê os Cálculos reais do PoB para uma skill da build. Retorna só métricas compactas; use metrics para pedir apenas o necessário e economizar contexto.",
        "schema": {
            "type": "object",
            "properties": {
                "skill": {"type": "string", "description": "Nome ou trecho da skill. Omitir usa a primeira skill disponível."},
                "metrics": {"type": "array", "items": {"type": "string"}, "maxItems": 20},
                "limit": {"type": "integer", "minimum": 1, "maximum": 20, "default": 18},
                "actor": {"type": "string", "enum": ["player", "minion"], "default": "player"},
                "buff_mode": {"type": "string", "enum": ["UNBUFFED", "BUFFED", "COMBAT", "EFFECTIVE"], "default": "EFFECTIVE"},
            },
            "additionalProperties": False,
        },
        "call": tool_calcs,
    },
    "search_passives": {
        "description": "Busca localmente na árvore real carregada pelo PoB e devolve poucos pontos relevantes. Não envia a árvore inteira ao Codex.",
        "schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "allocated": {"type": "boolean", "description": "true = já alocados; false = ainda não alocados."},
                "max_distance": {"type": "integer", "minimum": 1, "maximum": 99},
                "limit": {"type": "integer", "minimum": 1, "maximum": 30, "default": 12},
            },
            "additionalProperties": False,
        },
        "call": tool_search_passives,
    },
    "suggest_tree_paths": {
        "description": "Pede ao Finder para avaliar uma amostra de caminhos próximos da árvore via PoB, por uma única métrica e limite de pontos. É uma busca local limitada, não um otimizador global.",
        "schema": {
            "type": "object",
            "properties": {
                "metric": {"type": "string", "enum": ["CombinedDPS","IgniteDPS","Life","EnergyShield","Armour","Evasion","Mana","ManaRegen","AreaOfEffectMod","AreaOfEffectRadiusMetres","Duration","Cooldown","ManaCost"]},
                "skill": {"type": "string"},
                "max_points": {"type": "integer", "minimum": 1, "maximum": 5, "default": 2},
                "limit": {"type": "integer", "minimum": 1, "maximum": 12, "default": 8},
                "query": {"type": "string", "maxLength": 100},
            },
            "required": ["metric"],
            "additionalProperties": False,
        },
        "call": tool_tree_suggestions,
    },
    "preview_tree_change": {
        "description": "Mostra caminho/dependências e custo de adicionar ou remover um ponto sem calcular números. Não altera a build.",
        "schema": {
            "type": "object",
            "properties": {
                "node_id": {"type": "integer", "minimum": 1},
                "mode": {"type": "string", "enum": ["path", "isolated"], "default": "path"},
            },
            "required": ["node_id"],
            "additionalProperties": False,
        },
        "call": tool_preview_tree_change,
    },
    "compare_tree_change": {
        "description": "Simula no PoB adicionar/remover um ponto (com caminho ou isolado), compara métricas e restaura a build original. Use depois de preview_tree_change quando a mudança for importante.",
        "schema": {
            "type": "object",
            "properties": {
                "node_id": {"type": "integer", "minimum": 1},
                "mode": {"type": "string", "enum": ["path", "isolated"], "default": "path"},
                "skill": {"type": "string"},
                "metrics": {"type": "array", "items": {"type": "string"}, "maxItems": 20},
            },
            "required": ["node_id"],
            "additionalProperties": False,
        },
        "call": tool_compare_tree_change,
    },
    "search_catalog": {
        "description": "Pesquisa a base local RePoE por supports, passivas, ascendências ou toda a base. Retorna um conjunto pequeno e não inventa score de poder.",
        "schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "scope": {"type": "string", "enum": ["supports","passives","ascendancies","all"], "default": "all"},
                "kind": {"type": "string"},
                "mode": {"type": "string", "enum": ["match","all","unknown","incompatible"], "default": "all"},
                "limit": {"type": "integer", "minimum": 1, "maximum": 30, "default": 12},
            },
            "required": ["query"],
            "additionalProperties": False,
        },
        "call": tool_search_catalog,
    },
    "search_synergies": {
        "description": "Cruza relações semânticas RePoE para uma mecânica (ex.: Ignite, Area of Effect, Power Charge) e devolve evidências/cadeias candidatas compactas. É descoberta, não cálculo de poder.",
        "schema": {
            "type": "object",
            "properties": {
                "mechanic": {"type": "string"},
                "limit": {"type": "integer", "minimum": 1, "maximum": 12, "default": 8},
                "include_incompatible": {"type": "boolean", "default": False},
            },
            "required": ["mechanic"],
            "additionalProperties": False,
        },
        "call": tool_synergies,
    },
    "inspect_entity": {
        "description": "Abre um registro específico da base pelo id retornado por search_catalog/search_synergies, trazendo textos, stats e evidências sem JSON bruto da fonte.",
        "schema": {
            "type": "object",
            "properties": {"id": {"type": "string"}},
            "required": ["id"],
            "additionalProperties": False,
        },
        "call": tool_inspect_entity,
    },
    "economy_status": {
        "description": "Mapa de economia de recursos (método das âncoras): comece aqui. Devolve o método, os verbos e a lista de recursos por categoria.",
        "schema": {"type": "object", "properties": {}, "additionalProperties": False},
        "call": tool_economy_status,
    },
    "economy_anchors": {
        "description": "Âncoras candidatas ranqueadas: efeitos que REPLICAM, LEEM ou CONSOMEM um recurso para dano 'more', ou destravam teto/custo. by_resource mostra onde há mais multiplicadores possíveis. Palpite por regra sobre texto do jogo, não pontuação de poder.",
        "schema": {
            "type": "object",
            "properties": {
                "resource": {"type": "string", "description": "Opcional: limita a um recurso (ex.: power charge, freeze, rage)."},
                "kinds": {"type": "array", "items": {"type": "string"}, "description": "SKILL, SUPPORT, PASSIVE, NOTABLE, KEYSTONE, ASCENDANCY_NODE, META, UNIQUE, MOD, JEWEL_MOD (afixo de joia rara), TIME_LOST (afixo de raio), JEWEL_UNIQUE, TIMELESS, RUNE, SOUL_CORE, IDOL, AUGMENT. Atalhos: JEWELS, AUGMENTS, ITEMS, GEMS, TREE. Itens trazem degrau de obtenção, raio (valor depende dos nós ao redor) e aviso de socket exclusivo."},
                "ascendancy": {"type": "string", "description": "Esconde nós de outras ascendências."},
                "include_plain_reads": {"type": "boolean", "default": False},
                "include_universal": {"type": "boolean", "default": False},
                "limit": {"type": "integer", "minimum": 1, "maximum": 60, "default": 40},
            },
            "additionalProperties": False,
        },
        "call": tool_economy_anchors,
    },
    "economy_resource": {
        "description": "Um recurso em detalhe: quem PRODUCES, CONSUMES, READS, REPLICATES, UNLOCKS, LIMITS e AMPLIFIES, com o texto exato. Use verbs=[PRODUCES, UNLOCKS] para listar conectores de uma âncora.",
        "schema": {
            "type": "object",
            "properties": {
                "resource": {"type": "string"},
                "verbs": {"type": "array", "items": {"type": "string"}},
                "kinds": {"type": "array", "items": {"type": "string"}, "description": "Mesmos kinds e atalhos de economy_anchors (ex.: [JEWELS], [AUGMENTS], [RUNE, SOUL_CORE])."},
                "ascendancy": {"type": "string"},
                "limit_per_verb": {"type": "integer", "minimum": 1, "maximum": 40, "default": 25},
            },
            "required": ["resource"],
            "additionalProperties": False,
        },
        "call": tool_economy_resource,
    },
    "economy_pairs": {
        "description": "Pares skill -> skill: um registro PRODUZ um recurso (Whirlwind, Ignited Ground, lodged Spear...) e outro o LÊ, CONSOME ou REPLICA com dano 'more'. É a interação entre skills que costuma dar a assimetria. Hipótese por texto, mesma pontuação de economy_anchors; validar no lab com a condição do produtor ligada e desligada.",
        "schema": {
            "type": "object",
            "properties": {
                "resource": {"type": "string", "description": "Opcional: limita a um recurso (ex.: whirlwind, ignited ground)."},
                "kinds": {"type": "array", "items": {"type": "string"}, "description": "Mesmos kinds e atalhos de economy_anchors."},
                "ascendancy": {"type": "string"},
                "limit": {"type": "integer", "minimum": 1, "maximum": 40, "default": 30},
            },
            "additionalProperties": False,
        },
        "call": tool_economy_pairs,
    },
    "economy_lookup": {
        "description": "Texto completo de skills, supports, passivas, uniques, afixos de joia, Timeless, Runes, Soul Cores e Idols cujo nome ou texto contém a busca, com os recursos e verbos detectados em cada um.",
        "schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "kinds": {"type": "array", "items": {"type": "string"}, "description": "Mesmos kinds e atalhos de economy_anchors (ex.: [JEWELS], [AUGMENTS])."},
                "limit": {"type": "integer", "minimum": 1, "maximum": 30, "default": 30},
            },
            "required": ["query"],
            "additionalProperties": False,
        },
        "call": tool_economy_lookup,
    },
    "verify_anchor": {
        "description": "Mede no PoB, numa build mínima (arma branca, sem supports), quanto o dano de uma skill sobe com cargas e com cada estado do inimigo. Confirma ou derruba uma âncora do mapa: 'specific' são multiplicadores próprios da skill; 'generic' (shock, armadura quebrada) quase toda skill tem. Leva alguns segundos.",
        "schema": {
            "type": "object",
            "properties": {
                "skill": {"type": "string", "description": "Nome exato da skill ativa (ex.: Falling Thunder)."},
                "family": {"type": "string", "description": "Opcional: Quarterstaff, Spear, Mace, Bow, Crossbow, Elemental, Occult, Primal. Define a classe e a arma branca."},
                "level": {"type": "integer", "minimum": 1, "maximum": 100, "default": 14, "description": "Nível do personagem e do inimigo."},
            },
            "required": ["skill"],
            "additionalProperties": False,
        },
        "call": tool_verify_anchor,
    },
    "lab": {
        "description": (
            "Sessão de laboratório no PoB: uma build de trabalho num motor separado da build atual, montada e medida passo a passo. "
            "Ações (params entre chaves): "
            "equipe {op:'listar'|'planejar'|'analisar'|'memoria', objetivo?, agentes?:[ids], limite?:6, atual?:true para a build do Finder, xml?:XML do Hideout, sem_suporte?:nome} "
            "35 papéis locais sob demanda. Só analisar grava memória local e mede uma cópia do XML no PoB. "
            "Use objetivo para filtrar a memória. Texto e hipóteses não comprovam ganho. · "
            "open {from:'new'|'current'|'xml', class, ascendancy?, level, weapon?, name?, path?|xml?} (xml: export de fora, só o loadout ativo) · "
            "add_skill {gems:[[nome, nível, qualidade?],...]} (a primeira gem é a skill ativa; devolve o índice do grupo) · "
            "equip {slot, base} ou {slot, text} · config {values:{usePowerCharges:true, enemyLevel:14, ...}} · config_options {} · "
            "allocate {add:[ids], path?:true} | {remove:[ids]} | {nodes:[ids]} (ids de search_passives; add aloca o caminho até o nó; "
            "o PoB descarta nós sem ligação com o início, listados em dropped) · "
            "select {group, part?} (part = conjunto de stats da skill, ex. projéteis do Falling Thunder = 2) · stats {fields?} · "
            "skills com minion/companion devolvem também o bloco minion (DPS de um minion, saída de minion do PoB) · "
            "tree_search {budget, metrics:{nome:{group, field, part?, actor?:'minion'}}, weights:{nome:peso}} · "
            "gear_search {weapon_file:'staff.lua', weapon_tag:'warstaff', armour_tags?, metrics, weights, level?, trilha?} "
            "(abaixo do nível de mapas = campanha: peças com afixo e afixos por peça limitados por ato, judge.CAMPAIGN_GEAR) · "
            "export {name?, to_pob?:true} grava XML, código do PoB e o log das ações em builds-teste/ · "
            "stages {levels?:[15,30,45,60,75,90], gems?:[[skill, support, [gem, qualidade]...], ...] ou {nível: grupos} (cada bloco do seu nível em diante; "
            "a troca de skill espera a skill principal liberar e vira etapa própria, etapa_na_troca?:true; padrão: os grupos da sessão, sem os "
            "concedidos por item/nó), respecs?:[{level, remove:[ids], add:[ids], skills?, gear?, motivo}], gear?:{nível:[{slot, text, degrau}]}, "
            "config?, name?, trilha?, atributos?:{sobra:'Str'|'Dex'|'Int'}} grava a build por etapas de nível em builds-teste/<nome>/ (L<nível>.xml por etapa, árvore no orçamento "
            "do nível com os pontos de missão do PoB, gems no nível permitido, inimigo e penalidade da faixa, nós '+5 to any Attribute' escolhidos "
            "por etapa (requisitos de Str/Dex/Int primeiro, a sobra em `atributos.sobra`, padrão Str; sem a escolha o PoB não os conta), regex de busca "
            "dos vendedores por etapa (bases e afixos do gear, até 250 caracteres, nas Notes do XML e no etapas.md), etapas.md, "
            "um arquivo de loadouts e o juiz.json; respec = etapa à parte com antes/depois) · judge {path, trilha?} (ver judge_build) · close {}. "
            "Preparação de patch, antes do PoB e do RePoE novos: hypothesis {nome?, fonte?, gems?:[{skill, set?:{castTime, cooldown, "
            "critChance, baseMultiplier, storedUses, damageMultiplier, attackSpeedMultiplier, attackTime, manaCost, spiritReservationFlat, "
            "baseEffectiveness, incrementalEffectiveness}, scale?:{stat por nível: fator}, constant?:{stat fixo: valor}, statSet?}], "
            "mods?:[linhas de mod do PoB]} troca números de gems na memória do PoB 2 e aplica mods customizados em todo motor do lab até "
            "{reset:true}; sem argumentos mostra a ativa; mod que o PoB não entende é recusado; todo resultado sai marcado hipotese "
            "(estimativa das notas, não o PoB do patch; skill, keystone ou ascendência nova não é simulável assim) · "
            "patch_diff {antes?, depois?, name?} compara o catálogo RePoE importado na base com o snapshot baixado mais recente "
            "(gems novas/removidas/alteradas, nós da árvore) e grava o relatório em builds-teste/patch/ · "
            "usage {classe, skill?, amostra?:10 (sem cache, dezenas de segundos por personagem), liga?, momento?:'day-3'|'week-4', config?} "
            "uso real do poe.ninja × teste de remoção no PoB × nota do mapa: tira cada unique, joia, nó de ascendência e keystone de "
            "builds reais e mede DPS/EHP; marca 'lacuna do leitor' (muito usado, pesa, mapa 0) e 'valor fora do PoB' (muito usado, "
            "mede ~0); amostra com viés de topo; relatório em builds-teste/uso/ · "
            "amplifier_scan {ascendencias?, nivel?:80, pontos?:8, qualidade?:20, gear?:false, inimigo?:'ambos'|'normal'|'chefe'} detector de amplificador universal: ganho dos melhores "
            "pontos de cada ascendência numa bateria de 18 skills variadas (sem árvore nem supports; gear:true usa um kit degrau 2 com runas; soma o dano das skills concedidas e mede EHP); ranking por mediana x fração "
            "de skills com ganho >= 15%; a primeira rodada de todas as ascendências leva minutos; relatório em builds-teste/amplificador/ · "
            "brainstorm {op, ...} etapa antes do lab e do juiz, que nunca reprova: o fluxo da build (núcleo -> keywords -> vetores de escala "
            "-> validadas -> árvore, defesa, outros) em builds-teste/<nome>/brainstorm.json + brainstorm.html. ops: listar · "
            "criar {skill, nome?, interacao?, keywords?, pecas?, por_que?, sugerir?:false, refazer?} (keywords = tags da skill + recursos do texto) · "
            "ver {nome, completo?} · opcoes {keyword?, q?, grupo?:SUPPORT|SKILL|ARVORE|ASCENDENCIA|ITEM, skill?, offset?, limite?} "
            "(explorador: tudo do catálogo e do mapa ligado ao conceito, com tags, tipos, regra de tipos, relações e compatibilidade por tipos "
            "com a skill; q sozinho busca na base inteira) · condicoes {} (todas as condições do jogo: lidas pelo PoB com a opção de config, "
            "escritas no jogo sem leitura do PoB) · hit_espalha {so_hit?:true, limite?:40} (hit raro + ailment do hit + peça que espalha o "
            "ailment ou explode na morte, com o ganho do Gemling medido; pista, o PoB não modela espalhar) · entidade {id, skill?} ou {nome} · editar {nome, ops:[{op:'vetor', keyword, "
            "registro?|nome?, estado?, motivo?, criar_keyword?} | {op:'estado', id, estado: ideia|pendente|funciona|não funciona|caro demais, "
            "motivo?} | remover | keyword | remover_keyword | nucleo | arvore | defesa {estrutura, porque} | outros | nota]} · "
            "testar {nome, id, nivel?:30, nivel_support?:1} mede um vetor de support no PoB (com e sem) e grava o resultado · "
            "medir {nome, nivel?:60, familia?} medidor do resultado final: a skill sozinha, o fluxo inteiro (supports no grupo, uniques "
            "equipados, nós/joias/augments como linhas de mod; descartados fora) e o fluxo sem cada vetor; métrica pelo modo de uso "
            "(CombinedAvg sem velocidade de uso, CombinedDPS com), efeitos que o número não conta e histórico em medicoes · "
            "montar {nome, foco?:recursos|completo, trilha?:starter|desbalanceada, nivel?:60, encaixes?:5, nos?:2, nos_ascendencia?:4, "
            "min_ganho?:3, tempo?:300} monta sozinho em segundo plano; foco recursos (padrão): só supports, nós de ascendência (uma "
            "ascendência) e, na desbalanceada, uniques que geram, leem, gastam ou escalam um recurso que a skill toca; quem gera um "
            "recurso novo traz quem o usa e vice-versa; condição do inimigo/carga ligada só quando algo no fluxo gera o recurso; "
            "livro de recursos (quem gera, quem usa, o que falta) em montagem.recursos; foco completo: keywords + supports "
            "recomendados, árvore por último; nos dois a escolha soma a sinergia (ganho no fluxo menos ganho sozinha); escreve os "
            "escolhidos como vetores 'funciona' com a explicação e a história em montagem · montagem {nome} progresso e resultado · "
            "promover {nome, trilha?} escreve Vetores testados e Defesa na ancora.md (o que o juiz cobra) · galeria (todas as gems de skill e Spirit: ícone, tier, categoria, atributo, tags) · ficha {nome} (efeitos, linhas no nível 1 e 20, custo, reserva, tipos, supports recomendados, keywords do núcleo) · entrada {atributos:['STR'|'DEX'|'INT', ...]} ponto de partida por atributo (um, dois ou três): ascendências com os notáveis, armas, uniques com arte e texto, skills e supports da cor, cada peça com o que o mapa de economia lê nela. Tags e relações são pistas, não prova. "
            "Números são do PoB nas condições configuradas, não desempenho no jogo."),
        "schema": {
            "type": "object",
            "properties": {
                "action": {"type": "string", "description": "open, status, close, add_skill, equip, config, config_options, allocate, select, stats, tree_search, gear_search, export, stages, judge, hypothesis, patch_diff, usage, amplifier_scan, brainstorm"},
                "params": {"type": "object", "description": "Parâmetros da ação (ver descrição)."},
            },
            "required": ["action"],
            "additionalProperties": False,
        },
        "call": tool_lab,
    },
    "farm": {
        "description": (
            "Farm de PoE 2 pelos preços do exchange do poe.ninja (histórico diário em divine e volume por liga, e retratos ao "
            "vivo). Mede PREÇO DE SAÍDA, não lucro por hora; lucro só de sessão medida. Ações (params): "
            "ligas {} (ligas de desafio com economia; o poe.ninja só guarda as da versão atual) · historico {liga, refazer?} "
            "(baixa o histórico: um pedido por item, alguns minutos na primeira vez; cache em data/cache/farm/history) · "
            "janelas {liga, limite?:15} (pico dos dias 0-6 em divine × patamar dos dias 30-60 e o dia em que caiu à metade = "
            "aproximação de quando a fonte saturou) · recorrentes {ligas?:[...], min?:2} (abriu janela em várias ligas: vigiar "
            "no dia 1; sem ligas = todas) · valorizacao {liga} (comprar nos dias 1-2, vender nos dias 7/14/30; x_div > 1 = "
            "rendeu mais que guardar divine) · altas {liga} (alta brusca de insumo: data quando a estratégia se espalhou) · "
            "compras {ligas?, min?:2} · ranking_saidas {ligas?} (janela, valorização e alta por item; ordem explícita, sem "
            "nota) · retrato {liga?} (guarda um retrato do exchange; sem liga = a de desafio atual) · sinais {inicio:"
            "'AAAA-MM-DD', liga?, base?:[ligas passadas]} (saída cara, preço firme e volume subindo entre o 1º e o último "
            "retrato; precisa de 2+ retratos) · sessao {liga, estrategia, build, duracao_min, custo, receita, moeda?:'div'|"
            "'ex'|'chaos', precos:'fonte, data', rodadas?, notas?, data?} (escreve uma linha em private/farm/sessoes.md e "
            "devolve o lucro/h) · sessoes {estrategia?} (lista, mediana e ranking de lucro/h por estratégia e moeda) · "
            "mecanicas {precos?:true} (catálogo de mecânicas de farm: entrada, saídas, o que contar na sessão, passivas dos "
            "mestres do atlas Doryani/Hilda/Jado que citam a mecânica, lidas do cliente do jogo, e saídas mais caras do "
            "começo das ligas no cache) · estrategias {} (as montadas em private/farm/estrategias.json e as do levantamento, "
            "com sessões e lucro/h) · estrategia_salvar {nome, mecanicas:[ids], mestre?, passivas?:[ids, uma por fileira, "
            "até 4], subarvores?, tabuas?, waystone?, build?, entrada?, estado?, notas?} · estrategia_apagar {id} · atlas "
            "{refazer?} (relê mestres, subárvores e imagens do cliente). Sem a árvore completa do atlas."),
        "schema": {
            "type": "object",
            "properties": {
                "action": {"type": "string", "description": "ligas, historico, janelas, recorrentes, valorizacao, altas, compras, ranking_saidas, retrato, sinais, sessao, sessoes, mecanicas, estrategias, estrategia_salvar, estrategia_apagar, atlas"},
                "params": {"type": "object", "description": "Parâmetros da ação (ver descrição)."},
            },
            "required": ["action"],
            "additionalProperties": False,
        },
        "call": tool_farm,
    },
    "judge_build": {
        "description": (
            "Juiz das builds por etapas (PoE 2): lê cada L<nível>.xml de uma pasta (ou um XML) no PoB headless e devolve aprovada/reprovada "
            "com motivos. Legalidade: pontos de passiva (nível − 1 + pontos de missão do PoB) e de ascendência (ascensões por nível, "
            "[VERIFY]), soquete com joia, nível das gems, atributos, nível e item level dos itens, cada mod dentro do tier da base no item "
            "level, até 3 prefixos/3 sufixos, soquetes de runa da base. Degraus por trilha: supports por skill (campanha 3, starter 4, "
            "desbalanceada 5), support lineage, uniques e bases de liga ou ocultas no PoB só na desbalanceada. Sustentação: Spirit reservado, "
            "mana/s da skill principal contra regeneração, maldições contra o limite, resistências e vida+ES mínimas por faixa, config honesta "
            "(condição ligada precisa de produtor), penalidade de resistência da faixa. Avisa skill concedida pelo segundo conjunto de armas. "
            "Exige ancora.md na pasta (seções Skill, Por que, Alternativas, Evidência, Vetores testados com estado funciona | não funciona | caro demais | pendente, Defesa justificada pela região da árvore, e a linha Trilha:). Nota = √(DPS×EHP) do PoB, DPS do jogador ou de um minion (não é /100; só vale "
            "aprovada). Leva alguns segundos por etapa."),
        "schema": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Pasta de etapas ou XML: absoluto, relativo ao projeto, a builds/ ou a builds-teste/."},
                "trilha": {"type": "string", "enum": ["campanha", "starter", "desbalanceada"], "description": "Trilha do método: decide os limites de gear. Padrão: a linha 'Trilha:' do ancora.md, senão starter. Etapas abaixo do nível de mapas (65) são sempre campanha."},
            },
            "required": ["path"],
            "additionalProperties": False,
        },
        "call": tool_judge_build,
    },
}



def _codex_safe_schema(schema: dict) -> dict:
    """
    Codex 0.154.0 can reject otherwise-valid MCP tool schemas containing
    JSON-Schema validation keywords. Keep the exposed schema deliberately
    small and validate/range-limit inside each local tool implementation.
    """
    if not isinstance(schema, dict):
        return {"type": "object", "properties": {}}

    out = {"type": "object", "properties": {}}
    props = schema.get("properties") or {}
    for name, spec in props.items():
        if not isinstance(spec, dict):
            out["properties"][name] = {}
            continue

        item = {}
        typ = spec.get("type")
        if typ in {"string", "integer", "number", "boolean", "object", "array"}:
            item["type"] = typ

        desc = spec.get("description")
        if isinstance(desc, str) and desc:
            item["description"] = desc

        if typ == "array":
            child = spec.get("items") or {}
            child_type = child.get("type") if isinstance(child, dict) else None
            item["items"] = {"type": child_type} if child_type in {"string","integer","number","boolean","object"} else {}

        # Intentionally omit enum/default/minimum/maximum/maxItems/maxLength/
        # additionalProperties. The server enforces semantic constraints.
        out["properties"][name] = item

    required = schema.get("required")
    if isinstance(required, list) and required:
        out["required"] = [str(x) for x in required]

    return out


def _tool_list() -> list[dict]:
    names = [ACTIVE_TOOL] if ACTIVE_TOOL else list(TOOLS)
    return [
        {
            "name": name,
            "description": TOOLS[name]["description"],
            "inputSchema": _codex_safe_schema(TOOLS[name]["schema"]),
        }
        for name in names
        if name in TOOLS
    ]


def _result_text(payload: Any) -> str:
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def dispatch(message: dict) -> dict | None:
    method = message.get("method")
    request_id = message.get("id")
    params = message.get("params") or {}

    if method == "initialize":
        requested = str(params.get("protocolVersion") or MCP_VERSION)
        # MCP version negotiation: echo the requested version when supported.
        # Codex CLI 0.154.0 currently requests 2025-06-18.
        negotiated = requested if requested in SUPPORTED_MCP_VERSIONS else MCP_VERSION
        return {
            "jsonrpc": "2.0",
            "id": request_id,
            "result": {
                "protocolVersion": negotiated,
                "capabilities": {
                    "tools": {"listChanged": False}
                },
                "serverInfo": {
                    "name": SERVER_NAME,
                    "title": "PoE2 Synergy Finder",
                    "version": SERVER_VERSION,
                },
                "instructions": (
                    "Use the Synergy Finder tools for compact local PoE2 build analysis. "
                    "PoB is the numerical validator; RePoE is used for mechanical discovery. "
                    "Prefer small tool results and bounded tree suggestions."
                ),
            },
        }

    if method in {
        "notifications/initialized",
        "notifications/cancelled",
        "notifications/roots/list_changed",
    }:
        return None

    if method == "ping":
        return {"jsonrpc": "2.0", "id": request_id, "result": {}}

    if method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": request_id,
            "result": {
                "tools": _tool_list()
            },
        }

    if method == "tools/call":
        name = str(params.get("name") or "")
        arguments = params.get("arguments") or {}
        if ACTIVE_TOOL and name != ACTIVE_TOOL:
            return {
                "jsonrpc": "2.0",
                "id": request_id,
                "result": {
                    "isError": True,
                    "content": [{"type": "text", "text": f"Esta instância MCP expõe somente: {ACTIVE_TOOL}"}],
                },
            }
        meta = TOOLS.get(name)
        if meta is None:
            return {
                "jsonrpc": "2.0",
                "id": request_id,
                "result": {
                    "isError": True,
                    "content": [{"type": "text", "text": f"Ferramenta desconhecida: {name}"}],
                },
            }
        try:
            payload = meta["call"](arguments)
            return {
                "jsonrpc": "2.0",
                "id": request_id,
                "result": {
                    "content": [{"type": "text", "text": _result_text(payload)}],
                    "isError": False,
                },
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": request_id,
                "result": {
                    "isError": True,
                    "content": [{"type": "text", "text": str(exc)}],
                },
            }

    if method in {"resources/list", "resources/templates/list", "prompts/list"}:
        if method == "resources/templates/list":
            key = "resourceTemplates"
        elif method.startswith("resources"):
            key = "resources"
        else:
            key = "prompts"
        return {"jsonrpc": "2.0", "id": request_id, "result": {key: []}}

    if request_id is not None:
        return {
            "jsonrpc": "2.0",
            "id": request_id,
            "error": {"code": -32601, "message": f"Método MCP não suportado: {method}"},
        }
    return None


def serve() -> int:
    _configure_mcp_utf8()
    _stderr("MCP stdio iniciado. O stdout é reservado ao protocolo.")
    for raw in sys.stdin:
        raw = raw.strip()
        if not raw:
            continue
        try:
            message = json.loads(raw)
            if not isinstance(message, dict):
                raise ValueError("Mensagem JSON-RPC deve ser objeto.")
            params = message.get("params")
            args = params.get("arguments") if isinstance(params, dict) and params.get("name") == "lab" else None
            team = isinstance(args, dict) and args.get("action") == "equipe"
            if not team:
                _log("IN", message)
            reply = dispatch(message)
            if reply is not None:
                if not team:
                    _log("OUT", reply)
                _json_line(reply)
        except Exception as exc:
            _stderr("Mensagem inválida: " + str(exc))
    return 0


def self_test() -> int:
    print("Synergy Finder MCP", SERVER_VERSION)
    print("Protocolos MCP:", ", ".join(SUPPORTED_MCP_VERSIONS))
    print("Ferramentas:", ", ".join([ACTIVE_TOOL] if ACTIVE_TOOL else TOOLS))
    try:
        url = discover_url()
        status = _request(url, "/api/status")
        print("Finder:", url, "v" + str(status.get("app_version")))
        print("OK")
        return 0
    except Exception as exc:
        print("Finder não encontrado:", exc)
        print("O MCP está instalado; abra o Finder antes de usar no Codex.")
        return 2


def main() -> int:
    global ACTIVE_TOOL
    _configure_mcp_utf8()
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--tool", choices=sorted(TOOLS), help="Expõe somente uma tool MCP.")
    args = parser.parse_args()
    ACTIVE_TOOL = args.tool
    return self_test() if args.self_test else serve()


if __name__ == "__main__":
    raise SystemExit(main())
