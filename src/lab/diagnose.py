"""Diagnóstico do personagem real contra o plano (`GET /api/pob/diagnose?plan=`): o mais longe do alvo vem primeiro.

Porte do PoE 1 (`C:/PoE 1 Synergy/src/lab/diagnose.py`, 2026-11-29). Entrada: um snapshot (build do PoB 2 com o
personagem importado da conta: árvore, itens e gems reais) e a build por etapas (`<build>.loadouts.xml`). O snapshot
e a etapa do plano no nível do personagem são medidos no PoB headless com a mesma config da faixa (nível do inimigo e
penalidade de resistência); cada linha traz o valor atual, o alvo e a distância (0 = no alvo, 1 = falta tudo), e a
lista sai ordenada pela distância.

O alvo é o plano, não uma nota: vida, dano, resistências, Spirit, atributos, pontos, nós, gems, supports e gear da
etapa. Sem Righteous Fire nem links de soquete (PoE 1): no PoE 2 a linha equivalente é o número de supports do grupo
principal (Jeweller's Orbs). Números do PoB nas condições configuradas, não desempenho no jogo.
"""
from __future__ import annotations

import time
import xml.etree.ElementTree as ET
from pathlib import Path

from . import judge, pob_api, stages

FIELDS = ["Life", "EnergyShield", "TotalEHP", "FireResist", "ColdResist", "LightningResist", "ChaosResist",
          "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "CombinedDPS", "ManaUnreserved", "Spirit", "SpiritUnreserved",
          "Armour", "Evasion", "EffectiveMovementSpeedMod",
          "ManaCost", "ManaPerSecondCost", "ManaRegenRecovery", "ManaLeechGainRate", "Speed", "Duration", "TotalDPS", "TotalDot",
          "Mana", "BlockChance", "LifeRegenRecovery", "SpellSuppressionChance"]
TWO_HANDED = ("Quarterstaff", "Crossbow", "Bow", "Two Hand", "Staff", "Spear")  # arma que ocupa (ou dispensa) o Weapon 2 [VERIFY: Spear usa Buckler]
SLOTS = ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Belt"]
SNAPSHOT_WORD = "snapshot"
RESIST_CAP = 75  # a distância de resistência é sobre o teto, não sobre o alvo: faltar 3 de 6 não é "metade do caminho"


def select_loadout(xml: str, title: str) -> str:
    """XML só com o loadout `title` (Spec, SkillSet, ItemSet e ConfigSet de mesmo título) ativo."""
    root = ET.fromstring(xml)
    tree = root.find("Tree")
    for index, spec in enumerate(tree.findall("Spec") if tree is not None else [], 1):
        if (spec.get("title") or "Default") == title:
            tree.set("activeSpec", str(index))
            break
    else:
        raise ValueError(f"loadout não encontrado: {title}")
    for parent, tag, attr in ((root.find("Skills"), "SkillSet", "activeSkillSet"), (root.find("Items"), "ItemSet", "activeItemSet"),
                              (root.find("Config"), "ConfigSet", "activeConfigSet")):
        for s in (parent.findall(tag) if parent is not None else []):
            if (s.get("title") or "Default") == title:
                parent.set(attr, s.get("id"))
    return stages.active_only(ET.tostring(root, encoding="unicode"))


def stage_for(plan: dict, level: int, gems_now: set, main_now: str | None = None) -> dict | None:
    """Etapa do plano para o personagem: entre as de nível <= o dele, a mais avançada cuja skill principal é a que
    ele usa de fato (`main_now`, o maior grupo de gems). Quem ainda não fez a troca de skill é comparado com a
    etapa de antes da troca, não com a de depois. Sem etapa com essa skill, vale a última do nível."""
    best = None
    for lo in plan["loadouts"]:
        lvl = pob_api.title_level(lo["titulo"], plan["level"])
        if lvl > level:
            continue
        main = _main_gem(lo)
        key = (1 if main_now and main == main_now else 0, lvl, 1 if main and main in gems_now else 0, lo["indice"])
        if best is None or key > best[0]:
            best = (key, lo, lvl)
    if best is None:
        # personagem abaixo do nível de fechamento da primeira etapa (um L2 seguindo um guia cuja etapa 1 fecha no L15):
        # a etapa vale desde o L1, é o retrato do fim da faixa; `abaixo` diz que o alvo da árvore é o orçamento do nível (2026-12-05)
        lows = sorted(((pob_api.title_level(lo["titulo"], plan["level"]), lo["indice"], lo) for lo in plan["loadouts"]), key=lambda t: t[:2])
        if not lows:
            return None
        return {**lows[0][2], "nivel": lows[0][0], "abaixo": True}
    return {**best[1], "nivel": best[2]}


def _is_support(g: dict) -> bool:
    return str(g.get("skill_id") or "").startswith("Support")


def main_of(groups: list[dict]) -> tuple[str | None, int, int]:
    """(skill principal, grupo, posição entre as skills ativas do grupo) do personagem: o grupo com mais gems ligadas;
    nele, a primeira gem que não é suporte."""
    best = (0, None, 0, 0)
    for gi, grp in enumerate(groups, 1):
        if not grp["enabled"] or grp["source"]:
            continue
        on = [g for g in grp["gems"] if g["enabled"]]
        actives = [g for g in on if not _is_support(g)]
        if actives and len(on) > best[0]:
            best = (len(on), actives[0]["name"], gi, 1)
    return best[1], best[2], best[3]


def _main_gem(lo: dict) -> str | None:
    """Skill principal de um loadout: a primeira skill (não suporte) do maior grupo sem `source`, como `main_of` lê o
    personagem e como pob_api escolhe `grupo_principal`. O mainSocketGroup do PoB é um por arquivo (o da última etapa),
    então só desempata."""
    main = lo.get("main_group") or 1
    candidates = [(sum(1 for g in grp["gems"] if g["enabled"]), 1 if i == main else 0, -i, grp)
                  for i, grp in enumerate(lo["grupos"], 1) if grp["gems"] and not grp["source"]]
    if not candidates:
        return None
    group = max(candidates)[3]
    actives = [g for g in group["gems"] if not _is_support(g)]
    return (actives or group["gems"])[0]["name"]


def gem_where(name: str) -> str:
    """"Twister: gema bruta de skill nível 5, libera no L7": de onde a gem sai no PoE 2 (sem missão por classe)."""
    tier = pob_api.gem_tier(name)
    try:
        info = pob_api.data.gem_info(name) or {}
    except Exception:
        info = {}
    support = bool(info.get("support"))
    table = info.get("levels") or None
    libera = stages.unlock_level(table, None if support else tier) if (table or tier) else None
    return f"{name}: {pob_api.gem_where(name, tier, support)}" + (f", libera no L{libera}" if libera else "")


def has_swap(facts: dict) -> bool:
    """Há arma no segundo conjunto (Weapon 1 Swap / Weapon 2 Swap)."""
    return any(facts.get("slots", {}).get(s) for s in judge.SWAP_SLOTS)


def load_build(lab, xml: str, level: int, facts: dict, main_gem: str | None = None, weapon_set: int = 1) -> None:
    """Build nova no motor com o XML, a config da faixa, o conjunto de armas pedido e a skill principal selecionada.
    O motor reaproveita a build: um XML sem <Item> ou sem o Slot de um encaixe herdaria o gear da build anterior
    (a etapa do plano medida antes). Build nova antes de carregar zera itens, gems, árvore e config."""
    lab.new_build(facts["class"] or "Huntress", level)
    lab.load_xml(stages.second_weapon_set(xml) if weapon_set == 2 else xml, "diagnostico")
    lab.config(stages.stage_config(level))
    if main_gem:
        for i, g in enumerate(facts["groups"], 1):
            if g["enabled"] and any(x["name"] == main_gem and x["enabled"] for x in g["gems"]):
                actives = [x["name"] for x in g["gems"] if x["enabled"] and not _is_support(x)]
                try:
                    lab.select(i, actives.index(main_gem) + 1 if main_gem in actives else 1)
                except Exception:
                    pass
                break


def _measure(lab, xml: str, level: int, main_gem: str | None) -> tuple[dict, dict]:
    """Medidas do PoB (`FIELDS`) com `set_armas` = conjunto de armas empunhado. No PoE 2 cada skill usa o conjunto a que
    está presa e o jogo troca sozinho; a API da GGG não diz qual é e o PoB calcula com um só. Com arma no segundo
    conjunto, a skill principal é medida nos dois e fica o que dá mais dano (2026-12-05: o staff de um Druid no set II
    dava +1 nível e 67% de dano de spell que o PoB ignorava, e a ficha mostrava metade do que o jogo mostra)."""
    root = ET.fromstring(xml)
    root.find("Build").set("level", str(level))
    xml = ET.tostring(root, encoding="unicode")
    facts = judge.parse_build(xml)
    load_build(lab, xml, level, facts, main_gem)
    have = dict(lab.stats(FIELDS), set_armas=1)
    if main_gem and has_swap(facts):
        load_build(lab, xml, level, facts, main_gem, weapon_set=2)
        alt = dict(lab.stats(FIELDS), set_armas=2)
        if float(alt.get("CombinedDPS") or 0) > float(have.get("CombinedDPS") or 0):
            have = alt
        else:
            load_build(lab, xml, level, facts, main_gem)
    return have, facts


def _set_note(have: dict) -> list[str]:
    return ["medido com o segundo conjunto de armas (set II): é o que dá mais dano à skill"] if have.get("set_armas") == 2 else []


def _row(area, nome, atual, alvo, como, dist=None, detalhe=None) -> dict:
    if dist is None:
        dist = max(0.0, (alvo - atual) / max(abs(alvo), 1.0)) if isinstance(atual, (int, float)) and isinstance(alvo, (int, float)) else 0.0
    return {"area": area, "nome": nome, "atual": atual, "alvo": alvo, "distancia": round(min(1.0, max(0.0, dist)), 3), "como": como,
            "detalhe": detalhe or []}


def _usable(name: str, level: int) -> bool:
    """A gem já existe no nível: a tabela do PoB tem um nível de gem que o personagem alcança (sem tabela, sim)."""
    try:
        table = pob_api.data.gem_levels(name) or pob_api.data.gem_levels(name + " Support") or {}
    except Exception:
        table = {}
    return not table or min(table.values()) <= level


def diagnose(snapshot_xml: str, plan_xml: str, lab=None) -> dict:
    snap_xml = stages.active_only(snapshot_xml)
    snap_facts = judge.parse_build(snap_xml)
    level = snap_facts["level"]
    plan = pob_api.parse_loadouts(plan_xml)
    gems_now = {g["name"] for grp in snap_facts["groups"] if grp["enabled"] for g in grp["gems"] if g["enabled"]}
    main_now = main_of(snap_facts["groups"])[0]
    stage = stage_for(plan, level, gems_now, main_now)
    if stage is None:
        raise ValueError("o plano não tem etapa para o nível do personagem")
    main = _main_gem(stage)
    if lab is None:
        lab = pob_api.judge_lab()
    stage_xml = select_loadout(plan_xml, stage["titulo"])
    want, plan_facts = _measure(lab, stage_xml, level, main)
    ctx = lab.tree_context()
    kind = {n["id"]: n for n in ctx["nodes"]}
    have, facts = _measure(lab, snap_xml, level, main if main in gems_now else None)
    num = lambda d, k: float(d.get(k) or 0)
    rows = []
    # vida, dano, Spirit e movimento contra a etapa
    rows.append(_row("defesa", "Vida", round(num(have, "Life")), round(num(want, "Life")),
                     "vida nos afixos do gear (anel, cinto, peito, elmo, luvas, botas) e Força (+2 de vida por ponto); os nós \"+5 atributo\" do plano em Str"))
    rows.append(_row("dano", f"Dano da skill principal ({main or 'sem skill'})", round(num(have, "CombinedDPS")), round(num(want, "CombinedDPS")),
                     "nível das gems e os supports da etapa; os nós de dano do plano" if main in gems_now else f"a skill principal da etapa ({main}) não está no personagem",
                     detalhe=_set_note(have)))
    rows.append(_row("spirit", "Spirit para os buffs do plano", round(num(have, "Spirit")), round(num(want, "Spirit")),
                     "Spirit vem do peito, do amuleto e de cetros (implícito) e de nós; sem ele os buffs permanentes da etapa não ligam"))
    rows.append(_row("mobilidade", "Velocidade de movimento", round(num(have, "EffectiveMovementSpeedMod") * 100), round(num(want, "EffectiveMovementSpeedMod") * 100),
                     "botas com velocidade de movimento (afixo de botas; a regex da loja da etapa procura)"))
    # resistências: o alvo é o da etapa; do nível de mapas em diante, o teto do juiz
    cap = judge.meta_for(level).get("resistencia") or 0
    for field, label in (("FireResist", "fogo"), ("ColdResist", "gelo"), ("LightningResist", "raio")):
        alvo = max(round(num(want, field)), cap)
        atual = round(num(have, field))
        rows.append(_row("defesa", f"Resistência a {label}", atual, alvo, "sufixo de resistência no gear (anéis Two-Stone, cinto, botas) ou runas nos encaixes",
                         dist=max(0, alvo - atual) / RESIST_CAP))
    # atributos que travam gems ou itens
    for attr, label in (("Str", "Força"), ("Dex", "Destreza"), ("Int", "Inteligência")):
        need, got = num(have, "Req" + attr), num(have, attr)
        rows.append(_row("atributos", f"{label} para usar gems e itens", round(got), round(need),
                         f"afixo de {label.lower()} no amuleto ou anel; nó \"+5 to any Attribute\" da árvore", dist=0 if got >= need else (need - got) / max(need, 1)))
    # pontos de passiva e a árvore do plano
    def spent(nodes):
        return [n for n in nodes if n in kind and not kind[n].get("ascendancy") and str(kind[n].get("kind", "")) not in stages.FIXED_KINDS]
    plan_nodes, my_nodes = set(spent(stage["nodes"])), set(spent(facts["nodes"]))
    budget = stages.passive_points(level, stages.load_acts())
    free = max(0, budget - len(my_nodes))
    rows.append(_row("árvore", "Pontos de passiva gastos", len(my_nodes), budget, "pontos sem usar: aloque os próximos nós do plano",
                     dist=free / max(budget, 1), detalhe=[f"{free} ponto(s) sem usar (orçamento estimado para o nível {level}: nível − 1 + missões)"] if free else []))
    missing = [n for n in plan_nodes if n not in my_nodes]
    extra = [n for n in my_nodes if n not in plan_nodes]
    big = lambda ids: sorted(kind[n]["name"] for n in ids if str(kind[n].get("kind", "")).lower() in ("notable", "keystone"))
    # a etapa é o retrato do fim da faixa: antes do nível de fechamento, o alvo é o que cabe no orçamento do nível
    tree_goal = min(len(plan_nodes), budget) if stage.get("abaixo") or stage.get("nivel", level) > level else len(plan_nodes)
    tree_have = min(len(plan_nodes) - len(missing), tree_goal)
    rows.append(_row("árvore", "Nós do plano alocados", tree_have, tree_goal,
                     "siga a árvore da etapa no PoB (menu Loadouts); nós fora do plano saem com respec (ouro)"
                     + (f"; a etapa fecha no L{stage.get('nivel')} com {len(plan_nodes)} nós, o alvo aqui é o orçamento do nível" if tree_goal < len(plan_nodes) else ""),
                     dist=(tree_goal - tree_have) / max(tree_goal, 1),
                     detalhe=([f"faltam {len(missing)}" + (": " + ", ".join(big(missing)[:6]) if big(missing) else " (nós pequenos do caminho)")] if missing else []) +
                             ([f"{len(extra)} fora do plano: " + ", ".join(big(extra)[:6])] if extra else [])))
    # gems da etapa
    plan_gems, levels = [], {}
    for grp in stage["grupos"]:
        for g in grp["gems"]:
            if g["enabled"] and not grp["source"] and _usable(g["name"], level):
                plan_gems.append(g["name"]); levels[g["name"]] = g["level"]
    plan_gems = list(dict.fromkeys(plan_gems))
    lack = [g for g in plan_gems if g not in gems_now]
    rows.append(_row("gems", "Gems da etapa no personagem", len(plan_gems) - len(lack), len(plan_gems),
                     "cada linha diz de que gema bruta a gem sai e o nível em que libera (drop e recompensa de missão são gemas brutas)",
                     dist=len(lack) / max(len(plan_gems), 1), detalhe=[gem_where(g) for g in lack]))
    mine = {g["name"]: g["level"] for grp in facts["groups"] if grp["enabled"] for g in grp["gems"] if g["enabled"]}
    low = [f"{g} {mine[g]} (plano {levels[g]})" for g in plan_gems if g in mine and mine[g] + 2 < levels[g]]
    rows.append(_row("gems", "Gems com nível em dia", len([g for g in plan_gems if g in mine]) - len(low), len([g for g in plan_gems if g in mine]),
                     "gem abaixo do plano: corte uma gema bruta de nível mais alto (a gem não sobe sozinha no PoE 2)", dist=len(low) / max(len(plan_gems), 1),
                     detalhe=["abaixo: " + ", ".join(low[:6])] if low else []))
    # a próxima troca de skill do plano, quando o personagem já tem nível para ela (ou está a 5 níveis)
    swap = next((lo for lo in plan["loadouts"] if lo["indice"] > stage["indice"] and _main_gem(lo) and _main_gem(lo) != main), None)
    if swap is not None:
        swap_lvl = pob_api.title_level(swap["titulo"], plan["level"])
        if swap_lvl <= level + 5:
            need = list(dict.fromkeys(g["name"] for grp in swap["grupos"] if not grp["source"] for g in grp["gems"] if g["enabled"]))
            usable = [g for g in need if _usable(g, max(level, swap_lvl))]
            lack2 = [g for g in usable if g not in gems_now]
            late = f"; você está no {level}" if level > swap_lvl else ""
            rows.append(_row("gems", f"Troca do plano: {_main_gem(swap)} no nível {swap_lvl}{late}", len(usable) - len(lack2), len(usable),
                             "gems que faltam para fazer a troca, com a gema bruta de cada uma; confira também as linhas de Spirit e mana",
                             dist=len(lack2) / max(len(usable), 1), detalhe=[gem_where(g) for g in lack2]))
    # supports do grupo principal (no PoE 2 os encaixes de suporte vêm de Jeweller's Orbs, não de links)
    def supports(groups):
        return next((len([g for g in grp["gems"] if g["enabled"] and _is_support(g)]) for grp in groups if any(g["name"] == main for g in grp["gems"])), 0)
    rows.append(_row("gems", f"Supports na skill principal ({main})", supports(facts["groups"]), supports(stage["grupos"]),
                     "Jeweller's Orb abre o encaixe que falta; o support da etapa sai de uma gema bruta de suporte"))
    # gear: só os slots que a etapa do plano preenche (arma de duas mãos deixa Weapon 2 vazio de propósito)
    wanted = [s for s in SLOTS if s in plan_facts["slots"]] or SLOTS
    empty = [s for s in wanted if s not in facts["slots"]]
    rows.append(_row("gear", "Slots de equipamento preenchidos", len(wanted) - len(empty), len(wanted), "qualquer item no slot vazio já ajuda (vida e resistência)",
                     dist=len(empty) / max(len(wanted), 1), detalhe=["vazios: " + ", ".join(empty)] if empty else []))
    rows.sort(key=lambda r: -r["distancia"])
    for r in rows:
        r["estado"] = "longe" if r["distancia"] >= 0.4 else "médio" if r["distancia"] >= 0.15 else "perto" if r["distancia"] > 0 else "ok"
    return {"ok": True, "nivel": level, "classe": facts["class"], "ascendencia": facts["ascendancy"], "etapa": stage["titulo"] + (f" (fecha no L{stage.get('nivel')}; vale desde o começo)" if stage.get("abaixo") else ""),
            "consertar": [r for r in rows if r["estado"] != "ok"], "em_dia": [r for r in rows if r["estado"] == "ok"],
            "medidas": {k: have.get(k) for k in FIELDS}, "skill_principal": main,
            "arvore": {"alocados": sorted(set(facts["nodes"])), "plano": sorted(set(stage["nodes"]))},
            "set_armas": have.get("set_armas") or 1,
            "fonte": "snapshot e etapa do plano medidos no PoB 2 headless com a config da faixa; alvo = a etapa do plano (não é nota). "
                     "O que o PoB não modela (limpeza, flasks, charms em uso) fica de fora."}


def find_snapshot(classe: str | None = None) -> Path | None:
    """O snapshot: o XML mais recente da pasta Builds do PoB 2 com "snapshot" no nome; sem nenhum assim, a build
    comum (não .loadouts) salva por último nos últimos 7 dias, da mesma classe do plano. O painel mostra o nome
    do arquivo usado, para o jogador ver se é o certo."""
    from . import service
    pob_dir = service._pob_builds_dir()   # só a pasta do PoB: builds-teste tem etapas geradas, não personagens
    if not pob_dir or not pob_dir.is_dir():
        return None
    plain = [f for f in pob_dir.glob("*.xml") if not f.name.endswith(".loadouts.xml")]
    named = [f for f in plain if SNAPSHOT_WORD in f.name.lower()]
    if named:
        return max(named, key=lambda f: f.stat().st_mtime)
    recent = sorted((f for f in plain if time.time() - f.stat().st_mtime < 7 * 86400), key=lambda f: -f.stat().st_mtime)
    for f in recent:
        try:
            head = f.read_text(encoding="utf-8")[:4000]
        except OSError:
            continue
        if not classe or f'className="{classe}"' in head:
            return f
    return None


def judge_only(snapshot_xml: str, lab=None) -> dict:
    """Sem plano (2026-12-05): o personagem contra os alvos por faixa do juiz (`judge.METAS`, pontos, supports,
    atributos, mana, slots). Serve à campanha, quando ainda não há build por etapas escolhida. Mesmo formato do
    `diagnose`, com `etapa` = "alvos do juiz"; os alvos são escolha de método do juiz, não regra do jogo."""
    snap_xml = stages.active_only(snapshot_xml)
    facts0 = judge.parse_build(snap_xml)
    level = facts0["level"]
    main = main_of(facts0["groups"])[0]
    if lab is None:
        lab = pob_api.judge_lab()
    have, facts = _measure(lab, snap_xml, level, main)
    ctx = lab.tree_context()
    kind = {n["id"]: n for n in ctx["nodes"]}
    num = lambda d, k: float(d.get(k) or 0)
    meta = judge.meta_for(level)
    rows = []
    pool = round(num(have, "Life") + num(have, "EnergyShield"))
    rows.append(_row("defesa", "Vida + escudo de energia", pool, meta["vida_es"],
                     f"meta da faixa L{meta['desde']}+ do juiz; vida nos afixos do gear (anel, cinto, peito, elmo, luvas, botas) e Força"))
    cap = meta["resistencia"]
    for field, label in (("FireResist", "fogo"), ("ColdResist", "gelo"), ("LightningResist", "raio")):
        atual = round(num(have, field))
        if cap:
            rows.append(_row("defesa", f"Resistência a {label}", atual, cap, "sufixo de resistência no gear (anéis Two-Stone, cinto, botas) ou runas",
                             dist=max(0, cap - atual) / RESIST_CAP))
        else:
            rows.append(_row("defesa", f"Resistência a {label}", atual, 0, f"a campanha não cobra resistência (meta 0 até o L{stages.MAPS_LEVEL}); "
                             f"a penalidade da faixa já está na medida", dist=0))
    for attr, label in (("Str", "Força"), ("Dex", "Destreza"), ("Int", "Inteligência")):
        need, got = num(have, "Req" + attr), num(have, attr)
        rows.append(_row("atributos", f"{label} para usar gems e itens", round(got), round(need),
                         f"afixo de {label.lower()} no amuleto ou anel; nó \"+5 to any Attribute\" da árvore", dist=0 if got >= need else (need - got) / max(need, 1)))
    spent = [n for n in facts["nodes"] if n in kind and not kind[n].get("ascendancy") and str(kind[n].get("kind", "")) not in stages.FIXED_KINDS]
    budget = stages.passive_points(level, stages.load_acts())
    free = max(0, budget - len(spent))
    rows.append(_row("árvore", "Pontos de passiva gastos", len(spent), budget, "pontos sem usar: aloque nós de vida ou de dano da skill",
                     dist=free / max(budget, 1), detalhe=[f"{free} ponto(s) sem usar (orçamento estimado para o nível {level}: nível − 1 + missões)"] if free else []))
    asc_have = len([n for n in facts["nodes"] if n in kind and kind[n].get("ascendancy")])
    asc_want = judge.ascendancy_points(level)
    if asc_want:
        rows.append(_row("árvore", "Pontos de ascendência", asc_have, asc_want, "trials de ascendência (Sekhemas no Ato 2, Chaos no Ato 3)",
                         dist=max(0, asc_want - asc_have) / asc_want))
    track = judge.trilha_of(level, None)
    max_sup = judge.MAX_SUPPORTS.get(track, 3)
    sup = next((len([g for g in grp["gems"] if g["enabled"] and _is_support(g)]) for grp in facts["groups"] if main and any(g["name"] == main for g in grp["gems"])), 0)
    rows.append(_row("gems", f"Supports na skill principal ({main or 'sem skill'})", sup, max_sup,
                     f"Jeweller's Orb abre o encaixe; a trilha {track} usa até {max_sup} supports por skill (escolha do juiz)", dist=max(0, max_sup - sup) / max_sup))
    cost = judge.mana_per_second(have)
    regen = num(have, "ManaRegenRecovery") + num(have, "ManaLeechGainRate")
    if cost is not None and cost > 0:
        rows.append(_row("mana", "Mana por segundo da skill principal", round(regen, 1), round(cost, 1),
                         "regeneração de mana (amuleto, anel, nós) ou custo menor; frascos não contam", dist=max(0, cost - regen) / cost))
    slots = list(SLOTS)
    w1 = facts["items"].get(facts["slots"].get("Weapon 1") or -1) or {}
    if any(t in str(w1.get("base") or w1.get("name") or "") for t in TWO_HANDED if t != "Spear"):
        slots.remove("Weapon 2")  # arma de duas mãos: o Weapon 2 não existe
    empty = [s for s in slots if s not in facts["slots"]]
    rows.append(_row("gear", "Slots de equipamento preenchidos", len(slots) - len(empty), len(slots), "qualquer item no slot vazio já ajuda (vida e resistência)",
                     dist=len(empty) / len(slots), detalhe=["vazios: " + ", ".join(empty)] if empty else []))
    rows.sort(key=lambda r: -r["distancia"])
    for r in rows:
        r["estado"] = "longe" if r["distancia"] >= 0.4 else "médio" if r["distancia"] >= 0.15 else "perto" if r["distancia"] > 0 else "ok"
    return {"ok": True, "nivel": level, "classe": facts["class"], "ascendencia": facts["ascendancy"], "etapa": f"alvos do juiz (faixa L{meta['desde']}+, sem plano)",
            "consertar": [r for r in rows if r["estado"] != "ok"], "em_dia": [r for r in rows if r["estado"] == "ok"],
            "medidas": {k: have.get(k) for k in FIELDS}, "skill_principal": main,
            "arvore": {"alocados": sorted(set(facts["nodes"])), "plano": []},
            "set_armas": have.get("set_armas") or 1,
            "fonte": "snapshot medido no PoB 2 headless com a config da faixa; alvo = metas por faixa do juiz (src/lab/judge.py, escolha de método), "
                     "não a etapa de um plano. O que o PoB não modela (limpeza, flasks, charms em uso) fica de fora."}


def diagnose_files(plan_path: str | None, snapshot_path: str | None = None) -> dict:
    plan = pob_api.known_file(plan_path, "plano") if plan_path else None
    classe = pob_api.parse_loadouts(plan.read_text(encoding="utf-8"))["classe"] if plan else None
    snap = Path(snapshot_path).expanduser() if snapshot_path else find_snapshot(classe)
    if snap is None or not snap.is_file():
        raise FileNotFoundError('não achei o snapshot: no PoB 2, importe o personagem (Import/Export Build → Import from website) '
                                'e salve a build com "Snapshot" no nome, na pasta Builds do PoB')
    snap = pob_api.known_file(str(snap), "snapshot")
    out = diagnose(snap.read_text(encoding="utf-8"), plan.read_text(encoding="utf-8")) if plan else judge_only(snap.read_text(encoding="utf-8"))
    mtime = int(snap.stat().st_mtime)
    out["snapshot"] = {"nome": snap.name, "path": str(snap), "mtime": mtime, "minutos": max(0, int((time.time() - mtime) / 60))}
    return out
