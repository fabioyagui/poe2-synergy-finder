"""Entrada HTTP/MCP do laboratório.

Duas coisas moram aqui:

- `verify_anchor`: medição isolada, abre e fecha um motor próprio.
- a **sessão de laboratório**: uma build de trabalho num segundo motor, separada da
  build atual do Finder, que o agente monta e mede passo a passo (`handle`).

Uma sessão por vez; toda ação fica registrada e sai junto com o export.
"""
from __future__ import annotations

import base64
import json
import os
import re
import threading
import time
import zlib
from pathlib import Path

from src import pob_engine
from src.lab import bench, data, gear, hypothesis, judge, stages, tree
from src.lab.engine import DEFENCE_FIELDS, FIELDS, MINION_FIELDS, Lab, gem_level, normal, xml_groups

_lock = threading.RLock()
_session: dict | None = None
LEVEL_MIN, LEVEL_MAX = 1, 100
CLASSES = {"Witch", "Ranger", "Warrior", "Sorceress", "Huntress", "Mercenary", "Monk", "Druid",
           "Duelist", "Shadow"}  # Duelist e Shadow (1.0): só com a camada de árvore 1_0 e o prelúdio do motor (unarmedWeaponData)
PROJECT = Path(__file__).resolve().parents[2]
EXPORT_DIR = PROJECT / "builds-teste"
COMPACT = ["TotalDPS", "CombinedDPS", "AverageDamage", "Speed", "CritChance", "HitChance", "ManaCost", "ProjectileCount",
           "PowerCharges", "PowerChargesMax", "FrenzyCharges", "IgniteDPS", "BleedDPS", "PoisonDPS",
           "Life", "Mana", "EnergyShield", "Evasion", "Armour", "TotalEHP", "FireResist", "ColdResist", "LightningResist", "ChaosResist",
           "Spirit", "SpiritUnreserved"]
# Condições de configuração que o laboratório sabe ligar. Não é a lista completa do PoB.
CONFIG_OPTIONS = {
    "enemyLevel": "nível do inimigo (inteiro)",
    "enemyIsBoss": "None | Boss | Pinnacle | Uber",
    "resistancePenalty": "0 no ato 1, -10 no ato 2, -60 no fim de jogo",
    "usePowerCharges / useFrenzyCharges / useEnduranceCharges": "true liga as cargas no máximo",
    "overridePowerCharges": "número de Power Charges (0 = máximo)",
    "multiplierRage": "Rage atual",
    "conditionEnemyShocked / Frozen / Chilled / Ignited / Poisoned / Bleeding": "estado do inimigo",
    "conditionEnemyHeavyStunned / Stunned / Dazed / Pinned / Immobilised / ArmourBroken": "estado do inimigo",
    "conditionEnemyFullLife / LowLife / RareOrUnique": "estado do inimigo",
}


# ---------- verificação isolada ----------
def _family_of(skill: str, family: str | None) -> tuple[str, str]:
    catalog = data.skills_by_family()
    matches = {fam: name for fam, rows in catalog.items() for _tier, name in rows if name.casefold() == skill.casefold()}
    if family:
        if family not in data.FAMILY:
            raise ValueError(f"família inválida: {family}. Use uma de {', '.join(data.FAMILY)}.")
        if family not in matches:
            raise ValueError(f'"{skill}" não é uma skill ativa da família {family}.')
        return family, matches[family]
    if not matches:
        raise ValueError(f'"{skill}" não é uma skill ativa lançada do catálogo. Confira o nome com economy_lookup.')
    if len(matches) > 1:
        raise ValueError(f'"{skill}" existe em mais de uma família ({", ".join(sorted(matches))}); informe family.')
    (family, name), = matches.items()
    return family, name


def _require_engine():
    if not pob_engine.setup_status()["ready"]:
        raise RuntimeError("Motor PoB não configurado. Use Build atual → Motor PoB → Detectar.")


def verify_anchor(args: dict) -> dict:
    skill = str(args.get("skill") or "").strip()
    if not skill:
        raise ValueError("Informe a skill.")
    level = _level(args.get("level"), 14)
    family, name = _family_of(skill, args.get("family") or None)
    _require_engine()
    with _lock:
        with Lab() as lab:
            weapon = data.weapon_for(family, level)
            rows = bench.verify_anchor(lab, family, name, level)
    specific = [r for r in rows if not r["generic"]]
    return _with_hypothesis({
        "skill": name, "family": family, "class": data.FAMILY[family][0], "level": level, "weapon": weapon,
        "conditions_tested": list(bench.CONDITIONS),
        "specific": specific, "generic": [r for r in rows if r["generic"]],
        "verdict": ("âncora confirmada: multiplicador próprio medido no PoB" if specific else
                    "nenhum multiplicador próprio medido; só os genéricos (shock, armadura quebrada) ou nada"),
        "caveats": ["arma branca, sem supports, sem árvore, inimigo normal do mesmo nível",
                    "condições que o PoB não modela não aparecem (stages, empowered, consumo de Frenzy, minions)"],
    })


# ---------- sessão ----------
def _level(value, default=None) -> int:
    level = int(value if value not in (None, "") else default)
    if not LEVEL_MIN <= level <= LEVEL_MAX:
        raise ValueError(f"level deve ficar entre {LEVEL_MIN} e {LEVEL_MAX}.")
    return level


def _current() -> dict:
    if not _session:
        raise RuntimeError("Nenhuma sessão de laboratório aberta. Chame lab open primeiro.")
    _session["lab"].restart_if_dead()
    return _session


def _compact(stats: dict, keys=COMPACT) -> dict:
    out = {}
    for k in keys:
        v = stats.get(k)
        if isinstance(v, bool) or v in (None, 0, 0.0):
            continue
        out[k] = round(v, 1) if isinstance(v, float) else v
    return out


def _stats(lab: Lab, fields=None) -> dict:
    """Stats compactas do jogador; com minion na skill selecionada, também {"minion": {...}}."""
    raw = lab.stats(fields or FIELDS + DEFENCE_FIELDS, minion=True)
    out = {"stats": _compact(raw)}
    if raw.get("minion"):
        out["minion"] = _compact(raw["minion"], MINION_FIELDS)
    return out


def _log(action: str, params: dict):
    _session["log"].append({"t": round(time.time() - _session["t0"], 1), "action": action,
                            "params": json.loads(json.dumps(params, default=str))[:1] if isinstance(params, list) else
                            {k: (v if len(str(v)) < 200 else str(v)[:200] + "…") for k, v in params.items()}})


def _summary(s: dict) -> dict:
    lab: Lab = s["lab"]
    xml = lab.export_xml()
    return {"name": s["name"], "class": s["class"], "ascendancy": s["ascendancy"], "level": s["level"],
            "groups": xml_groups(xml), "selected": s.get("selected"), **_stats(lab), "actions": len(s["log"])}


def _measure_from(spec: dict):
    """metrics: {"nome": {"group": 1, "part": 2, "field": "TotalDPS", "actor": "minion"}} -> função que lê tudo de uma vez.

    actor "minion" lê a saída do minion/companion da skill do grupo; sem minion, a métrica vale 0.
    """
    if not isinstance(spec, dict) or not spec:
        raise ValueError('metrics deve ser {"nome": {"group": 1, "field": "TotalDPS", "part": opcional}}')
    for k, v in spec.items():
        if not isinstance(v, dict) or "field" not in v:
            raise ValueError(f'metrics[{k!r}] precisa de "field"')
        if v.get("actor", "player") not in ("player", "minion"):
            raise ValueError(f'metrics[{k!r}].actor deve ser "player" ou "minion"')

    def measure():
        s = _current()
        lab: Lab = s["lab"]
        out = {}
        for name, m in spec.items():
            group, part = int(m.get("group") or 1), m.get("part")
            key = (group, int(part)) if part else (group, None)
            if key != s.get("selected_key"):
                if part:
                    lab.select_part(group, int(part))
                else:
                    lab.select(group)
                s["selected_key"] = key
            if m.get("actor") == "minion":
                out[name] = (lab.stats(FIELDS, minion=True)["minion"] or {}).get(m["field"]) or 0
            else:
                out[name] = lab.stats(FIELDS + DEFENCE_FIELDS).get(m["field"]) or 0
        return out
    return measure


def _safe_name(name: str) -> str:
    return re.sub(r"[^\w\-. ]+", "_", str(name or "lab")).strip() or "lab"


def _pob_code(xml: str) -> str:
    return base64.b64encode(zlib.compress(xml.encode("utf-8"), 9)).decode().replace("+", "-").replace("/", "_")


def _pob_builds_dir() -> Path | None:
    home = Path(os.environ.get("USERPROFILE", Path.home()))
    for candidate in (home / "OneDrive" / "Documents" / "Path of Building (PoE2)" / "Builds",
                      home / "Documents" / "Path of Building (PoE2)" / "Builds"):
        if candidate.is_dir():
            return candidate
    return None


def act_open(p: dict) -> dict:
    global _session
    source = str(p.get("from") or "new")
    name = str(p.get("name") or f"lab {time.strftime('%Y-%m-%d %H%M')}")
    _require_engine()
    if _session:
        act_close({})
    lab = Lab()
    try:
        if source == "current":
            from src import pob_bridge
            xml = pob_bridge.load_current_xml()
            lab.load_xml(xml, name)
            info = pob_bridge.load_current() or {}
            cls, asc, level = info.get("class_name") or "", info.get("ascendancy") or "", int(info.get("level") or 1)
            if asc in ("None", ""):
                asc = ""
        elif source == "xml":
            # Build de fora (export do PoB, personagem do poe.ninja): {from:'xml', path} ou {from:'xml', xml}.
            xml = p.get("xml") or Path(str(p.get("path") or "")).read_text(encoding="utf-8")
            xml = stages.active_only(xml)  # só o loadout ativo: os outros iriam para as etapas e o merge
            lab.load_xml(xml, name)
            m = re.search(r'<Build [^>]*className="([^"]+)"[^>]*', xml)
            build_tag = m.group(0) if m else ""
            cls = m.group(1) if m else ""
            asc_m = re.search(r'ascendClassName="([^"]+)"', build_tag)
            asc = asc_m.group(1) if asc_m and asc_m.group(1) != "None" else ""
            lvl_m = re.search(r'\blevel="(\d+)"', build_tag)
            level = int(lvl_m.group(1)) if lvl_m else 1
        elif source == "new":
            cls = str(p.get("class") or "")
            if cls not in CLASSES:
                raise ValueError(f"class inválida: {cls!r}. Use uma de {', '.join(sorted(CLASSES))}.")
            asc = str(p.get("ascendancy") or "")
            if asc and asc not in lab.classes[cls]["ascendancies"]:
                raise ValueError(f"ascendância {asc!r} não é de {cls}: {', '.join(lab.classes[cls]['ascendancies'])}")
            level = _level(p.get("level"), 1)
            weapon = p.get("weapon")
            lab.new_build(cls, level, asc or None, weapon=normal(weapon) if weapon else None)
            lab.config(bench.enemy_config(level))
        else:
            raise ValueError('from deve ser "new", "current" ou "xml"')
    except Exception:
        lab.close()
        raise
    _session = {"lab": lab, "name": name, "class": cls, "ascendancy": asc, "level": level, "log": [], "t0": time.time(),
                "selected": None, "selected_key": None, "ordem": []}  # ordem: nós na ordem em que foram alocados
    _log("open", p)
    return _summary(_session)


def act_status(p: dict) -> dict:
    if not _session:
        return {"open": False}
    return {"open": True, **_summary(_current())}


def act_close(p: dict) -> dict:
    global _session
    if not _session:
        return {"open": False}
    actions = len(_session["log"])
    try:
        _session["lab"].close()
    finally:
        _session = None
    return {"open": False, "closed_after_actions": actions}


def act_add_skill(p: dict) -> dict:
    s = _current()
    raw = p.get("gems")
    if not isinstance(raw, list) or not raw:
        raise ValueError('gems deve ser uma lista: [["Falling Thunder", 5], ["Lightning Attunement", 1, 20]] ou [{"name","level","quality"}]')
    gems = []
    for g in raw:
        if isinstance(g, dict):
            g = [g.get("name"), g.get("level"), g.get("quality")]
        g = list(g) + [None, None]
        name, level, quality = str(g[0] or "").strip(), g[1], g[2]
        if not name:
            raise ValueError("gem sem nome")
        gem = (name, int(level) if level not in (None, "") else gem_level(s["level"]))
        if quality not in (None, ""):
            gem += (int(quality),)
        gems.append(gem)
    index = s["lab"].group(gems)
    s["lab"].select(index)
    s["selected"], s["selected_key"] = {"group": index, "part": None}, (index, None)
    _log("add_skill", p)
    return {"group": index, "groups": xml_groups(s["lab"].export_xml()), **_stats(s["lab"], FIELDS)}


def act_equip(p: dict) -> dict:
    s = _current()
    slot = str(p.get("slot") or "").strip()
    if not slot:
        raise ValueError("slot obrigatório (ex.: Weapon 1, Body Armour, Ring 1)")
    text = p.get("text")
    if not text and p.get("base"):
        text = normal(str(p["base"]))
    if not text:
        raise ValueError('informe text (texto do item como o PoB importa) ou base (nome da base branca)')
    s["lab"].equip(slot, str(text))
    _log("equip", p)
    return {"slot": slot, "item": str(text).splitlines()[1:3], **_stats(s["lab"])}


def act_config(p: dict) -> dict:
    s = _current()
    values = p.get("values") if isinstance(p.get("values"), dict) else {k: v for k, v in p.items() if k != "values"}
    if not values:
        raise ValueError('informe values: {"usePowerCharges": true, "enemyLevel": 14}')
    for k, v in values.items():
        if not isinstance(v, (bool, int, float, str)):
            raise ValueError(f"valor de {k} deve ser booleano, número ou texto")
    s["lab"].config(values)
    _log("config", p)
    return {"applied": values, **_stats(s["lab"])}


def act_config_options(p: dict) -> dict:
    return {"options": CONFIG_OPTIONS, "conditions_in_verify_anchor": list(bench.CONDITIONS),
            "note": "Lista curada; o PoB tem mais opções e condições que esta sessão ainda não enumera."}


def alloc_order(nodes: list[dict], new: set[int], prefer: list[int]) -> list[int]:
    """Ordem dos nós recém-alocados para `stages`: percurso a partir do início da classe (e da ascendência) pelos nós
    alocados, pegando a cada passo o nó alcançável de menor posição em `prefer` (a ordem pedida em `add`) e depois o
    menor id. Assim qualquer prefixo da ordem é ligado ao início, e uma ordem pedida que já era um caminho é mantida.
    Nós que o percurso não alcança (sem início alocado) vão ao fim, na mesma preferência."""
    by_id = {n["id"]: n for n in nodes}
    alloc = {n["id"] for n in nodes if n.get("allocated")}
    rank = {nid: i for i, nid in enumerate(prefer)}
    key = lambda i: (rank.get(i, len(rank)), i)
    visited = {i for i in alloc if by_id[i].get("kind") in ("ClassStart", "AscendClassStart")}
    frontier = {j for i in visited for j in by_id[i].get("links") or [] if j in alloc and j not in visited}
    out = []
    while frontier:
        pick = min(frontier, key=key)
        frontier.discard(pick)
        visited.add(pick)
        if pick in new:
            out.append(pick)
        frontier |= {j for j in by_id[pick].get("links") or [] if j in alloc and j not in visited}
    return out + sorted(new - set(out), key=key)


def act_allocate(p: dict) -> dict:
    """add/remove (ou nodes, o conjunto completo). Por padrão, add aloca também o caminho até o nó.

    O PoB poda nós sem ligação com o início da classe ou da ascendência: um nó isolado não entra na conta.
    Com path=false, add só põe o próprio nó; o que o PoB podar volta em "dropped".
    """
    s = _current()
    lab: Lab = s["lab"]
    ctx = lab.tree_context()
    known = {n["id"]: n for n in ctx["nodes"]}
    current = {n["id"] for n in ctx["nodes"] if n["allocated"]}
    adds = [] if p.get("nodes") is not None else [int(x) for x in p.get("add") or []]
    if p.get("nodes") is not None:
        wanted = {int(x) for x in p["nodes"]}
    else:
        wanted = current - {int(x) for x in p.get("remove") or []}
    unknown = sorted(x for x in wanted | set(adds) if x not in known)
    if unknown:
        raise ValueError(f"nós desconhecidos: {unknown[:10]}")
    with_path = p.get("path", True) not in (False, "false", 0)
    lab.set_nodes(s["class"], wanted, s["ascendancy"] or None)
    paths, errors = {}, {}
    for nid in adds:
        if nid in wanted:
            continue
        path = [nid]
        if with_path:
            try:
                path = lab.plan(nid, allow_sockets=True)["add_ids"] or [nid]
            except pob_engine.EngineError as exc:
                errors[known[nid]["name"]] = str(exc).split(": ", 1)[-1]
        wanted |= set(path)
        lab.set_nodes(s["class"], wanted, s["ascendancy"] or None)
        paths[known[nid]["name"]] = len(path)
    s["selected_key"] = None
    _log("allocate", p)
    after = {n["id"] for n in lab.tree_context()["nodes"] if n["allocated"]}
    # Ordem de alocação para `stages`: o que já estava, na ordem conhecida, e depois o que entrou agora, num percurso
    # ligado ao início da classe (ordem pedida em `add` como preferência): o corte por orçamento nunca fica desconectado.
    ctx_after = lab.tree_context()["nodes"]
    s["ordem"] = [n for n in s.get("ordem") or [] if n in after] + alloc_order(ctx_after, after - current - set(s.get("ordem") or []), adds)
    names = [known[x]["name"] for x in sorted(after - current)]
    out = {"allocated": len(after), "added": names[:40], "removed": len(current - after), "path_points": paths}
    dropped = sorted(wanted - after)
    if dropped:
        out["dropped"] = [{"id": x, "name": known[x]["name"]} for x in dropped[:20]]
        out["dropped_reason"] = "o PoB removeu nós sem ligação com o início da classe/ascendência; eles não contam nas stats"
    if errors:
        out["path_errors"] = errors
    return {**out, **_stats(lab)}


def act_select(p: dict) -> dict:
    s = _current()
    group, part, active = int(p.get("group") or 1), p.get("part"), int(p.get("active") or 1)
    if part:
        s["lab"].select_part(group, int(part), active)
    else:
        s["lab"].select(group, active)
    s["selected"], s["selected_key"] = {"group": group, "part": int(part) if part else None}, (group, int(part) if part else None)
    _log("select", p)
    return {"selected": s["selected"], **_stats(s["lab"], FIELDS)}


def act_stats(p: dict) -> dict:
    s = _current()
    fields = p.get("fields")
    if not (isinstance(fields, list) and fields):
        return _stats(s["lab"])
    stats = s["lab"].stats(fields, minion=True)
    out = {"stats": {k: stats.get(k) for k in fields}}
    if stats["minion"]:
        out["minion"] = {k: stats["minion"].get(k) for k in fields}
    return out


def act_tree_search(p: dict) -> dict:
    s = _current()
    budget = int(p.get("budget") or 0)
    if not 1 <= budget <= 60:
        raise ValueError("budget deve ficar entre 1 e 60 pontos")
    weights = p.get("weights") or {}
    measure = _measure_from(p.get("metrics") or {})
    if not weights or any(k not in p["metrics"] for k in weights):
        raise ValueError("weights deve usar os nomes de metrics")
    s["selected_key"] = None
    result = tree.greedy_tree(s["lab"], s["class"], budget, measure, weights, ascendancy=s["ascendancy"] or None,
                              notable_reach=int(p.get("notable_reach") or 6), small_reach=int(p.get("small_reach") or 2),
                              forced_first=p.get("forced_first") or None, allow_keystones=bool(p.get("allow_keystones")))
    s["ordem"] = (s.get("ordem") or []) + [x["id"] for x in result["ordem"] if x["id"] not in (s.get("ordem") or [])]
    _log("tree_search", p)
    return result


def act_gear_search(p: dict) -> dict:
    s = _current()
    weights = p.get("weights") or {}
    measure = _measure_from(p.get("metrics") or {})
    if not weights or any(k not in p["metrics"] for k in weights):
        raise ValueError("weights deve usar os nomes de metrics")
    weapon_file, weapon_tag = p.get("weapon_file"), p.get("weapon_tag")
    armour_tags = p.get("armour_tags") or ["dex_int_armour", "dex_armour", "int_armour"]
    if not (weapon_file and weapon_tag):
        raise ValueError('informe weapon_file (ex.: staff.lua) e weapon_tag (ex.: warstaff)')
    level = _level(p.get("level"), s["level"])
    xml = s["lab"].export_xml()
    s["selected_key"] = None
    result = gear.search_gear(s["lab"], xml, level, measure, weights, gear.default_slots(weapon_file, weapon_tag, armour_tags),
                              item_level=p.get("item_level"), prefixes=int(p.get("prefixes") or 3), suffixes=int(p.get("suffixes") or 3),
                              trilha=p.get("trilha"))
    paths = {}
    EXPORT_DIR.mkdir(exist_ok=True)
    for label, final in result["finais"].items():
        path = EXPORT_DIR / f"{_safe_name(s['name'])}-gear-{label}.xml"
        path.write_text(final["xml"], encoding="utf-8")
        paths[label] = str(path)
    s["lab"].load_xml(xml, s["name"])  # a sessão volta ao estado anterior à busca
    _log("gear_search", p)
    return {"sem_gear": result["sem_gear"], "slots": result["slots"],
            "finais": {k: v["stats"] for k, v in result["finais"].items()}, "arquivos": paths}


def act_export(p: dict) -> dict:
    s = _current()
    name = _safe_name(p.get("name") or s["name"])
    xml = s["lab"].export_xml()
    EXPORT_DIR.mkdir(exist_ok=True)
    xml_path, code_path, log_path = EXPORT_DIR / f"{name}.xml", EXPORT_DIR / f"{name}.codigo-pob.txt", EXPORT_DIR / f"{name}.log.json"
    xml_path.write_text(xml, encoding="utf-8")
    code_path.write_text(_pob_code(xml), encoding="utf-8")
    log_path.write_text(json.dumps({"name": s["name"], "class": s["class"], "level": s["level"], "log": s["log"]},
                                   ensure_ascii=False, indent=1), encoding="utf-8")
    out = {"xml": str(xml_path), "codigo_pob": str(code_path), "log": str(log_path)}
    if p.get("to_pob"):
        folder = _pob_builds_dir()
        if not folder:
            out["pob"] = "pasta de builds do Path of Building não encontrada"
        else:
            target = folder / f"{name}.xml"
            target.write_text(xml, encoding="utf-8")
            out["pob"] = str(target)
    _log("export", p)
    return out


def act_stages(p: dict) -> dict:
    """Build por etapas de nível (método do autor): um XML por nível de fechamento, mais etapas de respec.

    params: levels? [15, 30, ...] · gems? (grupos; padrão: os da sessão, sem os concedidos por item/nó) ·
    respecs? [{level, remove, add, skills, gear, motivo}] · gear? {nível: [{slot, text, degrau}]} · config? · name? · trilha? ·
    conjunto2? [níveis] (etapas medidas com o 2º conjunto de armas empunhado: Weapon 1 Swap / Weapon 2 Swap) ·
    gargalos? {nível: "clear|chefe|velocidade|defesa|sustentação: nota"} (o que segura a build dali em diante; vai para etapas.md) ·
    portao? {nível: "fecha|não fecha: nota"} (a condição sim/não da interação; "não fecha" = o juiz avisa que a skill final ainda não funciona)
    Grava builds-teste/<nome>/L<nível>.xml, .codigo-pob.txt, etapas.md, o arquivo de loadouts e o juiz.json.
    """
    s = _current()
    out = stages.run(s, p, EXPORT_DIR, _compact, _pob_code)
    # Toda build por etapas sai julgada; a sessão volta ao estado anterior.
    xml = s["lab"].export_xml()
    try:
        out["juiz"] = _verdict_summary(judge.judge_build(out["pasta"], s["lab"], p.get("trilha")))
        (Path(out["pasta"]) / "juiz.json").write_text(json.dumps(out["juiz"], ensure_ascii=False, indent=1), encoding="utf-8")
    finally:
        s["lab"].load_xml(xml, s["name"])
        s["selected_key"] = None
    _log("stages", p)
    return out


def _verdict_summary(result: dict) -> dict:
    """Veredito compacto: por etapa, aprovada, nota e os motivos de reprova."""
    return {"aprovada": result["aprovada"], "trilha": result["trilha"], "nota": result["nota"], "nota_definicao": result["nota_definicao"],
            "registro_ancora": result["registro_ancora"],
            "etapas": [{"arquivo": e["arquivo"], "aprovada": e["aprovada"], "nota": e["nota"], "medidas": e["medidas"],
                        "reprovas": [f"{f['regra']}: {f['motivo']}" for f in e["reprovas"]], "avisos": e["avisos"]}
                       for e in result["etapas"]],
            "regras": result["regras"]}


def judge_path(raw) -> Path:
    """Pasta de etapas ou XML: caminho absoluto, ou relativo ao projeto ou a builds-teste/."""
    text = str(raw or "").strip()
    if not text:
        raise ValueError("informe path: pasta de etapas (L<nível>.xml, etapas.md, ancora.md) ou um XML do PoB")
    path = Path(text)
    for candidate in ([path] if path.is_absolute() else [PROJECT / path, EXPORT_DIR / path, PROJECT / "builds" / path]):
        if candidate.exists():
            return candidate
    raise ValueError(f"não encontrado: {text} (procurado no projeto, em builds/ e em builds-teste/)")


def judge_build(args: dict) -> dict:
    """Julga uma build por etapas num motor próprio (não mexe na sessão de laboratório)."""
    path = judge_path(args.get("path"))
    _require_engine()
    with _lock:
        return _with_hypothesis(_verdict_summary(judge.judge_build(path, trilha=args.get("trilha"))))


def act_judge(p: dict) -> dict:
    """judge {path, trilha?}: veredito do juiz; usa o motor da sessão aberta quando há uma (e a devolve intacta)."""
    if not _session:
        path = judge_path(p.get("path"))
        _require_engine()
        return _verdict_summary(judge.judge_build(path, trilha=p.get("trilha")))
    s = _current()
    path = judge_path(p.get("path"))
    xml = s["lab"].export_xml()
    try:
        out = _verdict_summary(judge.judge_build(path, s["lab"], p.get("trilha")))
    finally:
        s["lab"].load_xml(xml, s["name"])
        s["selected_key"] = None
    _log("judge", p)
    return out


def act_hypothesis_gem(p: dict) -> dict:
    """hypothesis_gem {skill}: os números da gem na memória do PoB (nível 20), para montar uma hipótese sem JSON."""
    skill = str(p.get("skill") or "").strip()
    if not skill:
        raise ValueError("informe skill")
    _require_engine()
    if _session:
        return hypothesis.sample(_session["lab"], skill)
    with Lab() as lab:
        return hypothesis.sample(lab, skill)


def act_hypothesis(p: dict) -> dict:
    """hypothesis {nome?, fonte?, gems?:[{skill, set?:{castTime, cooldown, critChance, baseMultiplier, storedUses,
    damageMultiplier, attackSpeedMultiplier, attackTime, manaCost, spiritReservationFlat, baseEffectiveness,
    incrementalEffectiveness}, scale?:{stat por nível: fator}, constant?:{stat fixo: valor}, statSet?:índice}],
    mods?:[linhas de mod do PoB]} liga uma hipótese de patch em todo motor do lab; {reset:true} desliga; sem
    argumentos mostra a ativa. Serve para medir as notas de um patch antes do PoB novo: o número é estimativa e sai marcado."""
    if p.get("reset"):
        hypothesis.set_active(None)
        if _session:
            hypothesis.apply(_session["lab"])
            _log("hypothesis", p)
            return {"ativa": None, "stats": _compact(_session["lab"].stats(FIELDS + DEFENCE_FIELDS))}
        return {"ativa": None}
    if not p.get("gems") and not p.get("mods"):
        return {"ativa": hypothesis.active()}
    new = hypothesis.normalize(p)
    previous = hypothesis.active()
    _require_engine()
    hypothesis.set_active(new)
    try:
        lab = _session["lab"] if _session else Lab()  # Lab() já aplica a hipótese ativa ao iniciar
        try:
            bad = hypothesis.check_mods(lab, new["mods"])
            if bad:
                raise ValueError(f"o PoB não entende estes mods (seriam descartados calados): {bad}")
            report = hypothesis.apply(lab) if _session else lab.hypothesis_report
        finally:
            if not _session:
                lab.close()
    except Exception:
        hypothesis.set_active(previous)
        if _session:
            hypothesis.apply(_session["lab"])
        raise
    out = {"ativa": hypothesis.label(), "gems": report, "mods": new["mods"]}
    if _session:
        _log("hypothesis", p)
        out["stats"] = _compact(_session["lab"].stats(FIELDS + DEFENCE_FIELDS))
    return out


def act_patch_diff(p: dict) -> dict:
    """patch_diff {antes?, depois?, name?}: diff do catálogo RePoE entre a versão importada na base e o snapshot
    baixado mais recente (gems novas, removidas e alteradas; nós da árvore); grava o relatório em builds-teste/patch/."""
    from src import catalog_diff
    return catalog_diff.run(p.get("antes"), p.get("depois"), name=p.get("name"), out_dir=EXPORT_DIR / "patch")


def act_usage(p: dict) -> dict:
    """usage {classe, skill?, amostra?:10, liga?, momento?, config?:{...}, limite?:30}: uso real (poe.ninja) × teste de
    remoção no PoB × nota do mapa. Para cada personagem da amostra, tira um unique, uma joia, um nó de ascendência ou
    uma keystone por vez e mede DPS e EHP; marca "lacuna do leitor" (muito usado, pesa no PoB, mapa dá 0) e "valor
    fora do PoB" (muito usado, mede ~0). Motor próprio, em cache por personagem; grava builds-teste/uso/."""
    from src.lab import usage
    classe = str(p.get("classe") or p.get("class") or "").strip()
    if not classe:
        raise ValueError("classe obrigatória: a ascendência como o poe.ninja escreve (Gemling Legionnaire, Spirit Walker...)")
    config = p.get("config") if isinstance(p.get("config"), dict) else None
    out = usage.run(classe, str(p.get("skill") or ""), int(p.get("amostra") or 10), p.get("liga"), config,
                    momento=str(p.get("momento") or ""))
    limit = max(1, min(80, int(p.get("limite") or 30)))
    out["tabela"] = out["tabela"][:limit]
    return out


def act_amplifier_scan(p: dict) -> dict:
    """amplifier_scan {ascendencias?:[...], nivel?:80, pontos?:8, qualidade?:20, gear?:false, inimigo?:'ambos'|'normal'|'chefe', limite?:25}: detector de amplificador
    universal. Para cada ascendência, mede no PoB o ganho dos melhores pontos dela (gulosa, por skill) numa bateria
    de 18 skills variadas, sem árvore nem gear; ranking por mediana do ganho x fração de skills que ganham >= 15%.
    Motor próprio, cache por ascendência e skill; grava builds-teste/amplificador/."""
    from src.lab import amplifier
    asc = p.get("ascendencias") or p.get("ascendancies")
    args = (asc if isinstance(asc, list) and asc else None, int(p.get("nivel") or 80), int(p.get("pontos") or 8),
            int(p.get("qualidade") or 20))
    enemy = str(p.get("inimigo") or "ambos")
    if enemy == "ambos":
        normal = amplifier.scan(*args, gear=bool(p.get("gear")), enemy="normal")
        out = amplifier.scan(*args, gear=bool(p.get("gear")), enemy="chefe")
        out["comparacao"] = amplifier.write_comparison(normal, out)
        medians = {r["ascendencia"]: r["mediana"] for r in normal["ranking"]}
        for r in out["ranking"]:
            r["mediana_normal"] = medians.get(r["ascendencia"])
    else:
        out = amplifier.scan(*args, gear=bool(p.get("gear")), enemy=enemy)
    limit = max(1, min(40, int(p.get("limite") or 25)))
    out["ranking"] = out["ranking"][:limit]
    out.pop("por_skill", None)
    return out


_AUTO_JOBS: dict[str, dict] = {}  # montar sozinho: um job em segundo plano por brainstorm


def _auto_public(job: dict) -> dict:
    out = {k: v for k, v in job.items() if k not in ("thread",)}
    out["segundos"] = round(time.time() - job["inicio"])
    return out


def _ascendancy_of(p: dict, state: dict) -> str | None:
    """Ascendência do medidor: a do pedido (vazia limpa) ou a guardada no quadro."""
    if "ascendencia" in p:
        return str(p.get("ascendencia") or "").strip() or None
    return (state.get("medidor") or {}).get("ascendencia") or None


def _measure_both(lab, state: dict, family: str, level: int) -> dict:
    asc = (state.get("medidor") or {}).get("ascendencia") or None
    """Mede o fluxo; com hipótese de patch ligada, mede também no PoB instalado (hipótese desligada no mesmo motor)
    e devolve os dois números: `pob_instalado` = {base, fluxo, ganho_pct} e `hipotese` = o rótulo."""
    from src.lab import brainstorm as bs, hypothesis
    cls, weapon = data.FAMILY[family][0], data.weapon_for(family, level)
    hyp = hypothesis.active()
    if not hyp:
        return bs.measure_flow(lab, state, family, cls, weapon, level, "", asc)
    hypothesis.set_active(None)
    try:
        hypothesis.apply(lab)
        before = bs.measure_flow(lab, state, family, cls, weapon, level, "", asc)
    finally:
        hypothesis.set_active(hyp)
        hypothesis.apply(lab)
    result = bs.measure_flow(lab, state, family, cls, weapon, level, hypothesis.custom_mods(), asc)
    result["hipotese"] = hypothesis.label()
    result["pob_instalado"] = {"base": before["base"], "fluxo": before["fluxo"], "ganho_pct": before["ganho_pct"],
                               "metrica": before["metrica"]}
    pct = lambda a, b: round((a / b - 1) * 100, 1) if b else None
    result["hipotese_pct"] = {"base": pct(result["base"], before["base"]), "fluxo": pct(result["fluxo"], before["fluxo"])}
    return result


def _auto_worker(nome: str, family: str, level: int, opts: dict):
    from src import economy
    from src.lab import brainstorm as bs, brainstorm_auto as auto, hypothesis
    job = _AUTO_JOBS[nome]
    try:
        eco = economy.current_map()
        state = bs.load(nome)
        job["progresso"] = {"fase": "abrindo um motor PoB só para a montagem"}
        # sem o _lock: este Lab tem o seu próprio processo do PoB, e o _lock travaria o Finder inteiro (até o progresso)
        with Lab() as lab:
            job["progresso"] = {"fase": "juntando candidatos"}
            result = auto.run(lab, state, family, data.FAMILY[family][0], data.weapon_for(family, level), level,
                              hypothesis.custom_mods(), progress=lambda info: job.__setitem__("progresso", info),
                              eco=eco, **opts)
            out = auto.apply(eco, nome, result)
            job["progresso"] = {"fase": "medindo o fluxo final"}
            final = bs.load(nome)
            final["medidor"] = {**(final.get("medidor") or {}), "ascendencia": opts.get("ascendencia")}
            measured = _measure_both(lab, final, family, level)
        if hypothesis.active():
            out["montagem"]["hipotese"] = hypothesis.label()
        state = bs.load(nome)
        state["medidor"] = {"nivel": level, "familia": family, "ascendencia": opts.get("ascendencia")}
        bs.save(state)
        bs.record_measure(nome, measured)
        job.update(estado="pronto", resultado={"vetores_novos": out["vetores_novos"], "parou": out["montagem"]["parou"],
                                               "inicio": out["montagem"]["inicio"], "fim": out["montagem"]["fim"]})
    except Exception as e:  # o erro vai para a página; o job não derruba o servidor
        job.update(estado="erro", erro=str(e))


def act_brainstorm(p: dict) -> dict:
    """brainstorm {op, ...}: o fluxo antes do lab e do juiz (src/lab/brainstorm.py). Nunca reprova.
    op: listar {} · criar {nome?, skill, interacao?, keywords?, pecas?, por_que?, dano?, premissa?, sugerir?:false, refazer?} ·
    ver {nome, completo?} · opcoes {keyword?|q?, grupo?, skill?, offset?, limite?} · entidade {id, skill?} | {nome da skill} ·
    editar {nome, ops:[...]} · testar {nome, id, nivel?:30, nivel_support?:1} · medir {nome, nivel?:60, ascendencia?} ·
    montar {nome, foco?:recursos|completo, trilha?:starter|desbalanceada, nivel?:60, encaixes?:5, nos?:2, nos_ascendencia?:4,
    min_ganho?:3, tempo?:300, condicoes?:[condições declaradas verdadeiras], ascendencia?:Oracle (personagem nela, só os nós dela; fica no medidor)} (job em segundo plano; foco recursos: só peças que geram, leem ou gastam recursos do fluxo) ·
    montagem {nome} (progresso e resultado do job) · promover {nome, trilha?} · condicoes {} (todas as condições do jogo) ·
    hit_espalha {so_hit?:true, limite?:40} (hit raro + ailment do hit + peça que espalha o ailment; src/lab/hit_spread.py).
    completo:true devolve o estado inteiro (a página do Finder usa)."""
    from src import economy
    from src.lab import brainstorm as bs
    op = str(p.get("op") or "").strip()
    full = bool(p.get("completo"))

    def with_state(out: dict, nome: str) -> dict:
        if full:
            st = bs.load(nome)
            st["_medidor"] = bs.meter_status(st)  # só na resposta: o quadro mostra se a medição está desatualizada
            out["estado"] = st
        return out

    if op == "listar":
        return {"builds": bs.list_all()}
    if op == "criar":
        skill = str(p.get("skill") or "").strip()
        if not skill:
            raise ValueError("informe skill")
        state = bs.create(economy.current_map(), str(p.get("nome") or skill), skill, str(p.get("interacao") or ""),
                          p.get("keywords") or [], p.get("pecas") or [], str(p.get("por_que") or ""),
                          bool(p.get("refazer")), sugerir=bool(p.get("sugerir")),
                          dano=str(p.get("dano") or ""), premissa=str(p.get("premissa") or ""))
        return with_state(bs.summary(state), state["nome"])
    if op == "ver":
        state = bs.load(str(p.get("nome") or ""))
        return with_state(bs.summary(state, full=True), state["nome"])
    if op == "opcoes":
        return bs.options(p.get("keyword") or None, p.get("q") or None, p.get("grupo") or None, p.get("skill") or None,
                          int(p.get("offset") or 0), int(p.get("limite") or 40))
    if op == "entidade":
        if not p.get("id") and p.get("nome"):
            return bs.skill_keywords(str(p["nome"]))
        return bs.entity(str(p.get("id") or ""), p.get("skill") or None)
    if op == "editar":
        nome = str(p.get("nome") or "")
        return with_state(bs.edit(economy.current_map(), nome, p.get("ops")), nome)
    if op == "testar":
        nome, vid = str(p.get("nome") or ""), str(p.get("id") or "")
        state = bs.load(nome)
        v = next((x for x in state["vetores"] if x["id"] == vid), None)
        if not v or v.get("tipo") != "SUPPORT":
            raise ValueError("testar mede só vetores do tipo support")
        skill = (state["nucleo"].get("skills") or [""])[0]
        family, skill = _family_of(skill, p.get("familia") or None)
        level = _level(p.get("nivel"), 30)
        _require_engine()
        with _lock:
            with Lab() as lab:
                result = bs.measure_support(lab, family, data.FAMILY[family][0], data.weapon_for(family, level), skill,
                                            v["nome"], level, int(p.get("nivel_support") or 1))
        return with_state(bs.record_test(nome, vid, result), nome)
    if op == "promover":
        return bs.promote(str(p.get("nome") or ""), p.get("trilha") or None)
    if op == "montar":
        nome = str(p.get("nome") or "")
        state = bs.load(nome)
        job = _AUTO_JOBS.get(nome)
        if job and job["estado"] == "rodando":
            return with_state({"montagem_job": _auto_public(job)}, nome)
        skill = (state["nucleo"].get("skills") or [""])[0]
        family, _skill = _family_of(skill, p.get("familia") or (state.get("medidor") or {}).get("familia"))
        level = _level(p.get("nivel") or (state.get("medidor") or {}).get("nivel"), 60)
        _require_engine()
        opts = {"foco": str(p.get("foco") or "recursos"), "trilha": str(p.get("trilha") or "starter"),
                "encaixes": int(p.get("encaixes") or 5),
                "nos": int(p.get("nos") if p.get("nos") not in (None, "") else 2),
                "nos_ascendencia": int(p.get("nos_ascendencia") if p.get("nos_ascendencia") not in (None, "") else 4),
                "min_ganho": float(p.get("min_ganho") or 3), "tempo": max(30.0, min(1800.0, float(p.get("tempo") or 300))),
                "condicoes": [str(x) for x in (p.get("condicoes") or []) if str(x).strip()],
                "ascendencia": _ascendancy_of(p, state)}
        from src.lab import brainstorm_auto as auto
        if opts["trilha"] not in auto.TRILHAS:
            raise ValueError(f"trilha: {' ou '.join(auto.TRILHAS)}")
        if opts["foco"] not in auto.FOCOS:
            raise ValueError(f"foco: {' ou '.join(auto.FOCOS)}")
        job = {"nome": nome, "estado": "rodando", "inicio": time.time(), "nivel": level, "familia": family, **opts,
               "progresso": {"fase": "começando"}}
        _AUTO_JOBS[nome] = job
        job["thread"] = threading.Thread(target=_auto_worker, args=(nome, family, level, opts), daemon=True)
        job["thread"].start()
        return with_state({"montagem_job": _auto_public(job)}, nome)
    if op == "montagem":
        nome = str(p.get("nome") or "")
        job = _AUTO_JOBS.get(nome)
        out = {"montagem_job": _auto_public(job) if job else None}
        return with_state(out, nome) if not job or job["estado"] != "rodando" else out
    if op == "medir":
        nome = str(p.get("nome") or "")
        state = bs.load(nome)
        skill = (state["nucleo"].get("skills") or [""])[0]
        family, skill = _family_of(skill, p.get("familia") or (state.get("medidor") or {}).get("familia"))
        level = _level(p.get("nivel") or (state.get("medidor") or {}).get("nivel"), 60)
        asc = _ascendancy_of(p, state)
        state["medidor"] = {**(state.get("medidor") or {}), "ascendencia": asc}
        _require_engine()
        with _lock:
            with Lab() as lab:
                result = _measure_both(lab, state, family, level)
        state = bs.load(nome)
        state["medidor"] = {"nivel": level, "familia": family, "ascendencia": asc}
        bs.save(state)
        return with_state(bs.record_measure(nome, result), nome)
    if op == "galeria":
        return bs.skill_gallery()
    if op == "ficha":
        return bs.skill_sheet(str(p.get("nome") or ""))
    if op == "entrada":
        return bs.entry_by_attributes(p.get("atributos") or [])
    if op == "conceitos":
        return bs.concepts_list()
    if op == "condicoes":
        return bs.conditions_list()
    if op == "camadas":
        from src import patch_layer
        acao, versao = p.get("acao"), p.get("versao")
        if acao in ("ligar", "desligar"):
            if not versao:
                raise ValueError("camadas: 'versao' obrigatória para ligar ou desligar")
            patch_layer._set_ativa(str(versao), acao == "ligar")
        return patch_layer.status()
    if op == "hit_espalha":
        from src.lab import hit_spread
        return hit_spread.search(only_hit=p.get("so_hit", True) is not False, limit=int(p.get("limite") or 40))
    raise ValueError("op inválida: use listar, criar, ver, opcoes, entidade, editar, testar, medir, montar, montagem, promover, galeria, ficha, entrada, condicoes, camadas, conceitos ou hit_espalha")


def act_equipe(p: dict) -> dict:
    from src.team.service import run
    return run(p)


ACTIONS = {
    "equipe": act_equipe,
    "open": act_open, "status": act_status, "close": act_close, "add_skill": act_add_skill, "equip": act_equip,
    "config": act_config, "config_options": act_config_options, "allocate": act_allocate, "select": act_select,
    "stats": act_stats, "tree_search": act_tree_search, "gear_search": act_gear_search, "export": act_export,
    "stages": act_stages, "judge": act_judge, "hypothesis": act_hypothesis, "hypothesis_gem": act_hypothesis_gem, "patch_diff": act_patch_diff, "usage": act_usage, "amplifier_scan": act_amplifier_scan,
    "brainstorm": act_brainstorm,
}


def handle(action: str, params: dict | None) -> dict:
    fn = ACTIONS.get(str(action or "").strip())
    if not fn:
        raise ValueError(f"ação desconhecida: {action!r}. Ações: {', '.join(ACTIONS)}")
    with _lock:
        return _with_hypothesis(fn(params if isinstance(params, dict) else {}))


def _with_hypothesis(out):
    """Todo resultado medido com hipótese de patch ativa sai marcado."""
    label = hypothesis.label()
    if label and isinstance(out, dict) and "hipotese" not in out:
        out["hipotese"] = label
    return out
