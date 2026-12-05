"""Endpoints do overlay de campanha para as etapas: `GET /api/pob/stages/builds`, `GET /api/pob/stages?path=`.

Porte do PoE 1 (`C:/PoE 1 Synergy/src/lab/pob_api.py`, 2026-11-29) para o PoE 2. O overlay (PoE2 Rush Overlay) só
escolhe a etapa e desenha: toda a leitura fica aqui. A entrada é o arquivo de loadouts que `lab stages` grava (um
loadout por etapa: Spec, SkillSet, ItemSet e ConfigSet com o mesmo título) ou uma build comum salva no PoB 2; a pasta
ao lado (`etapas.md`, `juiz.json`) completa o que o XML não traz: degrau e nota do gear, avisos, gems presas e os
números medidos. O que não vem do PoB sai marcado em `estimativas`.

Diferenças do PoE 2 que este módulo respeita: sem bandido (pontos = nível − 1 + missões), sem recompensa de gem por
classe nem loja de gems por ato (a gem vem de Uncut Skill Gem: `onde` diz o nível da gema bruta, `recompensas` fica
vazio, `regex_por_ato` é nulo), sem links nem cores de soquete (a regex dos vendedores é a de `stages.vendor_regex`:
bases e afixos do gear; `regex_afixos` só os afixos), fim da campanha em `stages.MAPS_LEVEL`.
Os nomes dos campos são os do PoE 1 para o overlay funcionar sem mudança.
"""
from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

from src.lab import data, judge, stages

TITLE_LEVEL = re.compile(r"\(L(\d+)\)|^L(\d+)\b")
# marco no título: "L12 A1 Nome" ou "A1 Nome (L12)" (o PoE 2 não gera, mas um título assim ainda é lido)
MARCO = re.compile(r"^(?:L\d+ )?(A\d+ .+?)(?= \(L\d+\)| respec - |$)")
POB_STAGES_API = 1
ESTIMATIVAS = [
    "pontos.disponiveis: nível − 1 + pontos de missão do ato estimado pelo nível (Data/QuestRewards.lua do PoB 2; supõe "
    "todas as missões de ponto feitas); pontos.usados_estimado é o número de nós do Spec menos os inícios de classe e ascendência "
    "e os nós de ascendência que o nível permite (judge.ASCENSIONS).",
    "config.enemyLevel sem Input no ConfigSet é o nível da etapa; resistancePenalty sem Input é a da faixa "
    "(stages.RESIST_PENALTY: 0 no Ato 1, −10 no 2, −20 no 3, −30 no 4, −40/−50 nos Interlúdios, −60 nos mapas) [VERIFY in game].",
    "gem.libera é o nível de personagem em que a gema bruta alcança o tier da skill (RePoE crafting_level) ou o nível "
    "mínimo da gem no PoB; gem.onde diz esse tier. No PoE 2 não há recompensa de gem por classe nem loja de gems por ato: "
    "`pegar` sai como `drop` e `recompensas` fica vazio.",
    "metas são escolha de método do juiz (judge.METAS, judge.CAMPAIGN_GEAR), não regra do jogo; resistência só conta a partir "
    f"do nível de mapas (L{stages.MAPS_LEVEL}).",
    "regex_vendedor recalculada a partir do gear do loadout (bases e afixos, sem soquetes); limite de 250 caracteres da busca "
    "do PoE 2 [VERIFY in game]. regex_por_ato é nulo: a loja de gems por ato é do PoE 1.",
]


def _int(value, default=None):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


TITLE_LEVEL_WORD = re.compile(r"\bLevel (\d+)\b", re.I)
TITLE_ACT = re.compile(r"^Acts? (\d+)\b", re.I)
LINK_ID = re.compile(r"\{([A-Za-z0-9,]+)\}")  # "{1,2}": o vínculo entre conjuntos de nomes diferentes (PoB, Loadouts)
ACT_RANGE = re.compile(r"\bActs? (\d+)(?:\s*-\s*(\d+))?\b", re.I)


def title_level(title: str, default: int) -> int:
    """Nível da etapa pelo título: "L30", "(L30)", "Level 75 - ..." ou "Act 3" (fim do ato pela tabela do PoB)."""
    m = TITLE_LEVEL.search(title or "")
    if m:
        return int(m.group(1) or m.group(2))
    m = TITLE_LEVEL_WORD.search(title or "")
    if m:
        return int(m.group(1))
    m = TITLE_ACT.match(title or "")
    if m:
        acts = sorted(stages.load_acts())
        n = int(m.group(1))
        if 1 <= n < len(acts):
            return acts[n][0]
    return default


def _set_index(sets: list) -> tuple[dict, dict]:
    """Conjuntos (SkillSet, ItemSet, ConfigSet) por título e por id de vínculo entre chaves, como o PoB monta os loadouts."""
    by_title, by_link = {}, {}
    for s in sets:
        title = s.get("title") or "Default"
        m = LINK_ID.search(title)
        if m:
            for lid in m.group(1).split(","):
                by_link.setdefault(lid, s)
        else:
            by_title.setdefault(title, s)
    return by_title, by_link


def _act_set(sets: list, act: int):
    """Guia sem loadouts: o conjunto cujo título cobre o ato ("Act 1", "Acts 2-3", "Acts 2-4 Leveling Gear")."""
    for s in sets:
        m = ACT_RANGE.search(s.get("title") or "")
        if m and int(m.group(1)) <= act <= int(m.group(2) or m.group(1)):
            return s
    return None


def parse_loadouts(xml: str) -> dict:
    """Loadouts do XML do PoB 2: um por Spec cujo título também existe em SkillSet, ItemSet e ConfigSet (ou quando só há um)."""
    root = ET.fromstring(xml)
    build = root.find("Build")
    attrs = build.attrib if build is not None else {}
    tree, skills, items, config = root.find("Tree"), root.find("Skills"), root.find("Items"), root.find("Config")
    specs = tree.findall("Spec") if tree is not None else []
    skill_list = skills.findall("SkillSet") if skills is not None else []
    item_list = items.findall("ItemSet") if items is not None else []
    config_list = config.findall("ConfigSet") if config is not None else []
    indexes = [(_set_index(lst), lst) for lst in (skill_list, item_list, config_list)]
    item_by_id = {}
    for item in (items.findall("Item") if items is not None else []):
        text = "\n".join(l.strip() for l in (item.text or "").replace("&apos;", "'").splitlines() if l.strip())
        parsed = judge.parse_item(text)
        item_by_id[item.get("id")] = {**parsed, "texto": text}
    active_index = _int((tree.get("activeSpec") if tree is not None else None), 1) or 1

    def pick(index, lst, key, by_link):
        if len(lst) == 1:
            return lst[0]  # um conjunto só vale para todos os loadouts (como no PoB)
        return (index[1] if by_link else index[0]).get(key)

    # Os mesmos loadouts do menu do PoB: título igual nos quatro conjuntos, ou o mesmo id entre chaves ("{1}").
    # Guia que nomeia a árvore "Act 3" e as gems "Acts 2-3" não forma loadout no PoB; aqui vira uma etapa por ato,
    # com as gems e o gear do conjunto que cobre aquele ato (marcada `inferido`).
    candidates = []
    for index, spec in enumerate(specs, 1):
        title = spec.get("title") or "Default"
        m = LINK_ID.search(title)
        if m:
            name = LINK_ID.sub("", title).strip() or "Default"
            for lid in m.group(1).split(","):
                sets = [pick(ix, lst, lid, True) for ix, lst in indexes]
                candidates.append((index, spec, "%s {%s}" % (name, lid), sets, False))
            continue
        sets = [pick(ix, lst, title, False) for ix, lst in indexes]
        if len(specs) > 1 and None in sets:
            act = TITLE_ACT.match(title)
            if not act:
                continue  # não forma loadout no menu do PoB
            n = int(act.group(1))
            sets = [sets[0] if sets[0] is not None else _act_set(skill_list, n),
                    sets[1] if sets[1] is not None else _act_set(item_list, n), sets[2]]
            if sets[0] is None:
                continue
            candidates.append((index, spec, title, sets, True))
            continue
        candidates.append((index, spec, title, sets, False))

    loadouts = []
    for index, spec, title, (skill_set, item_set, config_set), inferred in candidates:
        nodes = [int(n) for n in (spec.get("nodes") or "").split(",") if n.strip().lstrip("-").isdigit()]
        groups = []
        for skill in (skill_set.findall("Skill") if skill_set is not None else []):
            gems = [{"name": g.get("nameSpec") or "", "level": _int(g.get("level"), 1), "quality": _int(g.get("quality"), 0),
                     "enabled": (g.get("enabled") or "true") != "false", "skill_id": g.get("skillId") or ""}
                    for g in skill.findall("Gem") if g.get("nameSpec")]
            # Grupo sem gem (concedido por nó/item, atributo source) fica na lista: mainSocketGroup do PoB conta todos.
            groups.append({"enabled": (skill.get("enabled") or "true") != "false", "source": skill.get("source"),
                           "label": skill.get("label") or "", "gems": gems})
        gear = []
        for slot in (item_set.findall("Slot") if item_set is not None else []):
            name, item_id = slot.get("name") or "", slot.get("itemId")
            if "Socket" in name or not item_id or item_id == "0" or item_id not in item_by_id:
                continue
            it = item_by_id[item_id]
            gear.append({"slot": name, "nome": it["name"], "base": it["base"], "raridade": it["rarity"], "texto": it["texto"],
                         "mods": it["explicits"], "item_level": it.get("item_level"), "level_req": it.get("level_req"),
                         "runas": it.get("runes") or []})
        inputs = {}
        for inp in (config_set.findall("Input") if config_set is not None else []):
            for key in ("number", "string", "boolean"):
                if inp.get(key) is not None:
                    inputs[inp.get("name")] = inp.get(key)
        loadouts.append({"titulo": title, "indice": index, "ativo": index == active_index, "nodes": nodes, "grupos": groups,
                         "gear": gear, "config": inputs, "main_group": _int(attrs.get("mainSocketGroup"), 1) or 1,
                         "inferido": inferred})
    notes = root.find("Notes")
    return {"nome": attrs.get("buildName") or "", "classe": attrs.get("className") or "", "ascendencia": attrs.get("ascendClassName") or "",
            "level": _int(attrs.get("level"), 1) or 1, "loadouts": loadouts, "notes": (notes.text or "") if notes is not None else ""}


GEAR_SLOT_WORDS = ("Weapon", "Helmet", "Body", "Gloves", "Boots", "Amulet", "Ring", "Belt", "Flask", "Jewel", "Charm")


def parse_etapas_md(md: str) -> dict:
    """Por título de etapa: gear {slot: {degrau, nota}}, avisos, gems presas, regex e motivo do respec, do etapas.md."""
    out = {}
    for title, body in re.findall(r"^## (.+?)\n(.*?)(?=^## |\Z)", md or "", re.M | re.S):
        gear = {}
        for slot, rest in re.findall(r"^- ([A-Za-z 0-9]+): (.+)$", body, re.M):
            parts = [p.strip() for p in rest.split(" · ")]
            if slot.startswith(GEAR_SLOT_WORDS):
                degrau = next((p.split(" ", 1)[1] for p in parts[1:] if p.startswith("degrau ")), "")
                nota = " · ".join(p for p in parts[1:] if not p.startswith("degrau "))
                gear[slot] = {"degrau": degrau, "nota": nota}
        regex = re.search(r"^Regex para a busca nos vendedores[^`]*`([^`]*)`", body, re.M)
        motivo = re.search(r"^Motivo: (.*)\.$", body, re.M)
        # Gems presas (~~nome~~) por grupo do plano: o XML da etapa não as traz; o overlay as mostra riscadas.
        presas = {int(n): re.findall(r"~~([^~]+)~~", rest) for n, rest in re.findall(r"^- grupo (\d+): (.*)$", body, re.M)}
        out[title.strip()] = {"gear": gear, "avisos": re.findall(r"^- Aviso: (.*)$", body, re.M), "presas": presas,
                              "regex": regex.group(1) if regex else "", "motivo": motivo.group(1) if motivo else ""}
    return out


def _same(a: str, b: str) -> bool:
    norm = lambda s: re.sub(r"[^\w]+", " ", str(s or "")).strip().casefold()
    return norm(a) == norm(b)


def _project() -> Path:
    return Path(__file__).resolve().parents[2]


def _folder_data(path: str | None) -> tuple[dict, dict]:
    """(etapas.md lido, juiz.json por arquivo) da pasta do arquivo da build, quando ela existe."""
    if not path:
        return {}, {}
    given = Path(str(path)).expanduser()
    folder = given.parent
    if not (folder / "etapas.md").exists():
        # Build copiada para a pasta de builds do PoB: a pasta de etapas do Finder tem o mesmo nome (sem .loadouts).
        stem = re.sub(r"\.loadouts$", "", given.stem)
        project = _project()
        folder = next((c for c in (project / "builds-teste" / stem, project / "builds" / stem) if (c / "etapas.md").exists()), folder)
    md, juiz = {}, {}
    try:
        if (folder / "etapas.md").exists():
            md = parse_etapas_md((folder / "etapas.md").read_text(encoding="utf-8"))
        if (folder / "juiz.json").exists():
            raw = json.loads((folder / "juiz.json").read_text(encoding="utf-8"))
            juiz = {Path(e["arquivo"]).stem: e for e in raw.get("etapas") or []}
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return md, juiz


def gem_tier(name: str) -> int | None:
    """Tier da gem (nível da gema bruta de que é cortada), do catálogo RePoE; None sem catálogo ou gem desconhecida."""
    try:
        return (data.gem_info(name) or {}).get("tier")
    except Exception:
        return None


def _is_support(g: dict) -> bool:
    if str(g.get("skill_id") or "").startswith("Support"):
        return True
    try:
        info = data.gem_info(g["name"])
    except Exception:
        info = None
    return bool(info and info.get("support"))


def gem_where(name: str, tier: int | None, support: bool) -> str:
    """Onde a gem nasce no PoE 2: cortada de uma Uncut Skill/Support Gem do nível do tier (drop e recompensa de missão
    são gemas brutas, sem lista por classe). Sem tier conhecido, só o tipo."""
    kind = "gema bruta de suporte" if support else "gema bruta de skill"
    return f"{kind} nível {tier}" if tier else kind


def _gem_rows(groups: list[dict], level: int) -> list[list[dict]]:
    rows = []
    for group in groups:
        gems = []
        for i, g in enumerate(group["gems"]):
            try:
                table = data.gem_levels(g["name"])
            except Exception:
                table = None
            need = (table or {}).get(g["level"])  # nível de personagem exigido pelo nível desta gem
            support = _is_support(g)
            tier = gem_tier(g["name"])
            # Como stages.gem_plan: o tier só segura a skill ativa (a primeira do grupo); o suporte libera pelo nível da gem.
            libera = stages.unlock_level(table, tier if i == 0 and not support else None) if (table or tier) else 1
            gems.append({"name": g["name"], "level": g["level"], "quality": g["quality"], "enabled": g["enabled"],
                         "liberada": g["enabled"] and libera <= level and (need is None or need <= level),
                         "libera": libera, "nivel_exigido": need, "suporte": support, "tier": tier,
                         "onde": gem_where(g["name"], tier, support), "marco": ""})
        rows.append({"enabled": group["enabled"], "source": group["source"], "label": group["label"], "gems": gems})
    return rows


def _changes(cur: dict, nxt: dict) -> list[str]:
    out = []
    if nxt.get("respec"):
        out.append(f"respec: {nxt['respec']}")
    main_cur = next((g["gems"][0]["name"] for g in cur["gems"] if g["gems"] and not g["source"] and g["gems"][0]["liberada"]), None)
    main_nxt = next((g["gems"][0]["name"] for g in nxt["gems"] if g["gems"] and not g["source"] and g["gems"][0]["liberada"]), None)
    if main_nxt and main_nxt != main_cur:
        out.append(f"troca de skill: {main_nxt}")
    have = {g["name"] for grp in cur["gems"] for g in grp["gems"] if g["liberada"]}
    new = [g["name"] for grp in nxt["gems"] for g in grp["gems"] if g["liberada"] and g["name"] not in have]
    if new:
        out.append("gems que liberam: " + ", ".join(dict.fromkeys(new)))
    cur_gear = {g["slot"]: g["nome"] + "|" + g["base"] for g in cur["gear"]}
    changed = [g["slot"] for g in nxt["gear"] if cur_gear.get(g["slot"]) != g["nome"] + "|" + g["base"]]
    if changed:
        out.append("gear nova: " + ", ".join(changed))
    delta = nxt["pontos"]["disponiveis"] - cur["pontos"]["disponiveis"]
    if delta > 0:
        out.append(f"+{delta} pontos de passiva")
    return out


PICKUP_ORDER = {"missao": 0, "compra": 1, "drop": 2}


def _pickups(prev: dict | None, cur: dict) -> list[dict]:
    """O que pegar nesta etapa: gems liberadas agora que a etapa anterior não tinha (na primeira, todas). No PoE 2 toda
    gem vem de gema bruta (drop ou recompensa de missão, sem lista por classe): `tipo` é sempre `drop`, `npc` vazio e
    `onde` diz o nível da gema bruta. Grupos concedidos por nó ou item ficam fora. Cada gem recebe `nova` nas linhas."""
    have = {g["name"] for grp in (prev or {}).get("gems", []) for g in grp["gems"] if g["liberada"]} if prev else set()
    out, seen = [], set()
    for grp in cur["gems"]:
        for g in grp["gems"]:
            g["nova"] = bool(g["liberada"] and not grp["source"] and g["name"] not in have)
            if g["nova"] and g["name"] not in seen:
                seen.add(g["name"])
                out.append({"name": g["name"], "level": g["level"], "tipo": "drop", "npc": "", "marco": "", "libera": g["libera"],
                            "onde": g["onde"], "aqui": False})
    out.sort(key=lambda x: (PICKUP_ORDER[x["tipo"]], x["libera"], x["name"]))
    return out


def _spent(nodes: list[int], has_ascendancy: bool, level: int) -> int:
    """Pontos gastos estimados: nós do Spec menos o início da classe e, com ascendência, o início dela e os nós de
    ascendência que o nível permite (judge.ASCENSIONS); bate com o `Pontos:` do etapas.md nas builds de `lab stages`."""
    return max(0, len(nodes) - 1 - ((1 + judge.ascendancy_points(level)) if has_ascendancy else 0))


def stages_for_pob(build_xml: str, path: str | None = None) -> dict:
    """Etapas da build: uma por loadout, com gems e onde nascem, gear com degrau, regex dos vendedores, o que a
    campanha cobra (penalidade, pontos, metas), avisos, números do juiz e o próximo marco."""
    if not str(build_xml or "").strip():
        raise ValueError("build_xml vazio")
    try:
        parsed = parse_loadouts(build_xml)
    except ET.ParseError as exc:
        raise ValueError(f"build_xml inválido: {exc}") from exc
    md, juiz = _folder_data(path)
    acts = stages.load_acts()
    etapas = []
    for lo in parsed["loadouts"]:
        title = lo["titulo"]
        level = title_level(title, parsed["level"])
        marco = MARCO.match(title)
        respec = re.search(r" respec - (.+)$", title)
        decl = next((v for k, v in md.items() if _same(k, title)), {})
        verdict = next((v for k, v in juiz.items() if _same(k, title)), None)
        gems = _gem_rows(lo["grupos"], level)
        # Gems do plano ainda presas nesta etapa (do etapas.md): grupo i do plano = i-ésimo grupo sem `source` do XML.
        planned = [g for g in gems if not g["source"]]
        for gi, names in (decl.get("presas") or {}).items():
            if 0 < gi <= len(planned):
                have = {g["name"] for g in planned[gi - 1]["gems"]}
                locked = [{"name": n, "level": 0, "quality": 0, "enabled": True, "skill_id": ""} for n in names if n not in have]
                if locked:
                    rows = _gem_rows([{"enabled": True, "source": None, "label": "", "gems": locked}], level)[0]["gems"]
                    planned[gi - 1]["gems"] += [dict(r, liberada=False) for r in rows]
        degraus = decl.get("gear") or {}
        gear = [{**{k: v for k, v in g.items() if k != "texto"}, "degrau": degraus.get(g["slot"], {}).get("degrau", ""),
                 "nota": degraus.get(g["slot"], {}).get("nota", "")} for g in lo["gear"]]
        # Grupo principal: mainSocketGroup é um por arquivo (não por loadout), então vale o maior grupo com gems liberadas
        # e sem `source` (o grupo da skill principal é o que tem mais supports); empate pelo mainSocketGroup.
        main = lo["main_group"]
        candidates = [(sum(1 for g in grp["gems"] if g["liberada"]), 1 if i == main else 0, -i, grp)
                      for i, grp in enumerate(gems, 1) if grp["gems"] and not grp["source"]]
        main_index = gems.index(max(candidates)[3]) + 1 if candidates else None  # 1-based, como o PoB numera os grupos
        regex = stages.vendor_regex(lo["gear"]) if lo["gear"] else ""
        penalty = _int(lo["config"].get("resistancePenalty"), None)
        meta = judge.meta_for(level)
        pieces, per_piece = judge.campaign_gear(level) if level < judge.MAPS_LEVEL else (None, None)
        avisos = list(decl.get("avisos") or [])
        if verdict:
            avisos += [f"juiz: {r}" for r in verdict.get("reprovas") or []]
            avisos += [a for a in verdict.get("avisos") or [] if a not in avisos]
        etapas.append({
            "titulo": title, "level": level, "marco": marco.group(1) if marco else "", "respec": respec.group(1) if respec else "",
            "ativo": lo["ativo"], "indice": lo["indice"], "inferido": lo["inferido"],
            "config": {"enemyLevel": _int(lo["config"].get("enemyLevel"), level),
                       "resistancePenalty": penalty if penalty is not None else stages.resistance_penalty(level),
                       "penalidade_estimada": penalty is None},
            "pontos": {"disponiveis": stages.passive_points(level, acts), "usados_estimado": _spent(lo["nodes"], bool(parsed["ascendencia"]), level),
                       "ascendencia": judge.ascendancy_points(level)},
            "gems": gems, "grupo_principal": main_index, "gear": gear, "regex_vendedor": regex, "regex_por_ato": None,
            "regex_afixos": stages.vendor_affix_regex(lo["gear"]) if lo["gear"] else "",
            "metas": {"desde": meta["desde"], "resistencia": meta["resistencia"], "vida_es": meta["vida_es"],
                      "gear_campanha": {"pecas_com_afixo": pieces, "afixos_por_peca": per_piece} if pieces else None,
                      "trilha": judge.trilha_of(level, None)},
            "medidas": (verdict or {}).get("medidas"), "aprovada": (verdict or {}).get("aprovada"),
            "avisos": avisos, "motivo_respec": decl.get("motivo") or (respec.group(1) if respec else ""),
        })
    for i, e in enumerate(etapas):
        nxt = etapas[i + 1] if i + 1 < len(etapas) else None
        e["proximo"] = {"titulo": nxt["titulo"], "level": nxt["level"], "mudancas": _changes(e, nxt)} if nxt else None
        e["pegar"] = _pickups(etapas[i - 1] if i > 0 else None, e)
    return {"ok": True, "pob_stages_api": POB_STAGES_API, "recompensas": {},
            "build": {"nome": parsed["nome"], "classe": parsed["classe"], "ascendencia": parsed["ascendencia"], "level": parsed["level"]},
            "ativo": next((e["titulo"] for e in etapas if e["ativo"]), None), "etapas": etapas,
            "fonte": {"etapas_md": bool(md), "juiz_json": bool(juiz), "rota_campanha": False},
            "estimativas": ESTIMATIVAS}


# ---------- arquivos conhecidos ----------
def _loadout_dirs() -> list[Path]:
    """Onde ficam as builds por etapas: a pasta Builds do PoB 2 (OneDrive ou Documents) e builds-teste/ do projeto."""
    from . import service
    dirs = [service._pob_builds_dir(), _project() / "builds-teste"]
    return [d for d in dirs if d and d.is_dir()]


def list_loadout_builds() -> list[dict]:
    """Arquivos `<build>.loadouts.xml` (um loadout por etapa) nas pastas conhecidas, mais recentes primeiro.

    Um nome aparece uma vez só: a mesma build costuma estar na pasta do PoB (a que o jogador abre) e em
    builds-teste (a que o laboratório gerou); vale a da pasta do PoB, que vem primeiro em `_loadout_dirs`."""
    vistos: dict[str, dict] = {}
    for d in _loadout_dirs():
        for f in list(d.glob("*.loadouts.xml")) + list(d.glob("*/*.loadouts.xml")):
            try:
                st = f.stat()
            except OSError:
                continue
            nome = f.name[: -len(".loadouts.xml")]
            vistos.setdefault(nome.lower(), {"nome": nome, "path": str(f), "pasta": str(d), "mtime": int(st.st_mtime),
                                             "tipo": "etapas"})
    # As builds salvas no próprio PoB 2 (guias, imports): cada loadout vira uma etapa; sem loadouts, uma só.
    from . import service
    pob_dir = service._pob_builds_dir()
    if pob_dir and pob_dir.is_dir():
        for f in list(pob_dir.glob("*.xml")) + list(pob_dir.glob("*/*.xml")):
            if f.name.endswith(".loadouts.xml"):
                continue
            nome = f.stem
            if nome.lower() in vistos:
                continue
            try:
                st = f.stat()
            except OSError:
                continue
            vistos[nome.lower()] = {"nome": nome + " (PoB)", "path": str(f), "pasta": str(pob_dir),
                                    "mtime": int(st.st_mtime), "tipo": "pob"}
    return sorted(vistos.values(), key=lambda x: -x["mtime"])


def known_file(path: str, what: str = "build") -> Path:
    """O arquivo, se existe e está numa das pastas conhecidas (o overlay manda só o caminho, nunca o XML)."""
    f = Path(str(path or "")).expanduser()
    if not f.is_file() or not any(d in f.resolve().parents for d in _loadout_dirs()):
        raise FileNotFoundError(f"{what} fora das pastas conhecidas ou inexistente: {path}")
    return f


def stages_for_file(path: str) -> dict:
    """`stages_for_pob` lido de um arquivo das pastas conhecidas."""
    f = known_file(path, "build")
    out = stages_for_pob(f.read_text(encoding="utf-8"), str(f))
    out["arquivo"] = {"nome": f.name, "path": str(f), "mtime": int(f.stat().st_mtime)}
    return out


# ---------- motor para o diagnóstico ----------
_LAB = None


def judge_lab():
    """Motor headless próprio dos endpoints ao vivo, aberto uma vez (abrir um por pedido custa segundos; reaproveitado, décimos)."""
    global _LAB
    from src.lab.engine import Lab
    if _LAB is None:
        _LAB = Lab()
    else:
        _LAB.restart_if_dead()
    return _LAB


def generate_stages(source: str = "current", path: str | None = None, name: str | None = None, levels=None, trilha: str | None = None) -> dict:
    """Build por etapas com um clique (pedido do autor, 2026-12-05): abre no lab a build atual do Finder (a última
    importada na página) ou um XML das pastas conhecidas (`path`: Snapshot do PoB, export), roda `lab stages` com os
    padrões (níveis DEFAULT_LEVELS, gems e árvore do XML, gear da campanha) e fecha. A pasta sai em builds-teste e
    aparece em `list_loadout_builds` (o seletor "seguir" do painel). Recusa se há uma sessão do lab aberta por fora."""
    from . import service
    service._require_engine()
    with service._lock:
        if service._session is not None:
            raise RuntimeError("há uma sessão do lab aberta (MCP/Python); feche-a com lab close antes de gerar etapas")
        if path:
            f = known_file(path, "build")
            opened = service.act_open({"from": "xml", "path": str(f), "name": name or f.stem.replace(".loadouts", "")})
        else:
            opened = service.act_open({"from": "current", "name": name or "build atual"})
        try:
            p = {"name": name or opened.get("name")}
            if levels:
                p["levels"] = levels
            if trilha:
                p["trilha"] = trilha
            out = service.act_stages(p)
        finally:
            service.act_close({})
    juiz = out.get("juiz") or {}
    return {"ok": True, "pasta": out.get("pasta"), "loadouts": out.get("loadouts"), "etapas_md": out.get("etapas_md"),
            "nome": Path(str(out.get("loadouts") or "")).name.replace(".loadouts.xml", ""), "classe": opened.get("class"), "ascendencia": opened.get("ascendancy"),
            "etapas": [{"arquivo": e.get("arquivo"), "level": e.get("level"), "aprovada": e.get("aprovada"), "nota": e.get("nota"), "reprovas": e.get("reprovas") or []}
                       for e in juiz.get("etapas") or []],
            "aprovada": juiz.get("aprovada"), "nota": juiz.get("nota"), "trilha": juiz.get("trilha"),
            "fonte": "lab stages com os padrões: níveis fixos, gems e árvore do XML cortadas por nível, gear da campanha por ato; cada etapa medida e julgada no PoB 2 headless"}
