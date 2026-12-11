"""Build por etapas de nível: um XML do PoB por faixa, com gems, árvore e inimigo daquele nível (PoE 2).

Método do autor (Game Brain, 2026-10-18): cada etapa fecha num nível, é válida sozinha e tem os
seus próprios números medidos; um respec é uma etapa à parte, com números antes e depois no
mesmo nível. Porte do projeto PoE 1 (2026-10-24) com as regras do PoE 2: sem maestrias e sem
bandido; pontos de missão lidos de Data/QuestRewards.lua do PoB; ascendência pelos Trials (ver
judge.ASCENSIONS); penalidade de resistência por ato. A parte pura não depende do motor; `run`
usa a sessão de laboratório aberta.
"""
from __future__ import annotations

import copy
import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path

from src.lab import bench, data
from src.lab.engine import DEFENCE_FIELDS, FIELDS, MINION_FIELDS, Lab, gem_level, xml_groups

DEFAULT_LEVELS = (15, 30, 45, 60, 75, 90)
# (nível em que o PoB considera o ato, pontos de missão acumulados até ali), calculado como em
# Modules/Build.lua do PoB 2 a partir de Data/QuestRewards.lua (0.5). `load_acts` lê o PoB instalado.
ACTS_FALLBACK = ((1, 0), (12, 4), (28, 8), (44, 12), (51, 16), (62, 24))
FIXED_KINDS = {"ClassStart", "AscendClassStart"}  # tipos de nó do PoB que não custam ponto
# Nível a partir do qual a etapa é de mapas (fim da campanha 0.5, Interlúdios incluídos). [VERIFY in game]
MAPS_LEVEL = 65
# Penalidade de resistência elemental por nível de área: (nível a partir do qual vale, penalidade). Início de cada
# ato pelo world_areas.json do RePoE PoE 2 (Ato 2 área 16, Ato 3 33, Ato 4 46, Interlúdios 54) e valores da wiki
# do PoE 2 ("Maximum Resistances": −10 por ato até o Ato 4; Interlúdios por área, 54–59 −40 e 60–64 −50; 65+ −60).
# O nível do personagem faz as vezes do nível da área. Conferido em 2026-11-07. [VERIFY in game]
RESIST_PENALTY = ((1, 0), (16, -10), (33, -20), (46, -30), (54, -40), (60, -50), (MAPS_LEVEL, -60))
APROXIMACOES = [
    "Regex da busca dos vendedores por etapa (Notes do XML e abaixo do gear): bases das armas, tokens curtos dos afixos do "
    "gear da etapa e as outras bases, nessa ordem, cortada em VENDOR_REGEX_MAX caracteres. Supõe busca sem distinguir "
    "maiúsculas e o limite de 250 caracteres da busca de itens do PoE 2 [VERIFY in game].",
    "Pontos de passiva = nível − 1 + pontos de missão do último ato cujo nível o personagem já alcançou (tabela que "
    "Modules/Build.lua do PoB monta de Data/QuestRewards.lua; supõe todas as missões de ponto feitas). Pontos de "
    "conjunto de armas (weapon set) não são contados à parte.",
    "A árvore de cada etapa segue a ordem de alocação da sessão (tree_search e allocate). Nós alocados antes "
    "disso (build carregada) não têm ordem e entram primeiro.",
    "Nós de ascendência entram na ordem em que a sessão os alocou, até os pontos da última ascensão cujo nível o "
    "personagem já alcança (judge.ASCENSIONS, [VERIFY in game]); o início da ascendência é fixo.",
    "Penalidade de resistência pelo nível (como nível de área): 0 no Ato 1, −10 no Ato 2 (16), −20 no Ato 3 (33), −30 no "
    "Ato 4 (46), −40 e −50 nos Interlúdios (54 e 60) e −60 a partir do nível de mapas (RESIST_PENALTY: atos do RePoE, "
    "valores da wiki do PoE 2) [VERIFY in game].",
    "Gems cujo nível mínimo é maior que o nível da etapa ficam de fora dela (anotado em cada etapa); cada gem mostra o nível "
    "de personagem que a libera (skill ativa: o nível em que a gema bruta alcança o tier dela). Um bloco de gems "
    "{nível: grupos} troca a skill só quando a skill principal libera (um bloco pedido antes sobe para esse nível) e cada "
    "troca vira uma etapa própria (`etapa_na_troca`, padrão sim).",
    "Gear: sem `gear` no pedido, é o da sessão em todas as etapas. Com `gear` {nível: [{slot, text, degrau?}]}, cada "
    "etapa usa os itens definidos até o seu nível (o mais recente por slot); o PoB não impede equipar item de nível "
    "acima do personagem.",
    "`conjunto2`: níveis das etapas medidas com o 2º conjunto de armas empunhado (Weapon 1 Swap / Weapon 2 Swap; "
    "useSecondWeaponSet no XML). O PoB 2 calcula um conjunto por vez: a skill principal dessas etapas é a do set 2 e as "
    "skills presas ao set 1 (escudo) não calculam nelas.",
    "Skills concedidas por item ou nó (ex.: Hysseg's Claw, Wild Protector) ficam como o PoB as gera; os números de "
    "minion são de um minion, não do grupo.",
    "Nós \"+5 to any Attribute\": o PoB só os conta com a escolha gravada no XML (AttributeOverride); cada etapa escolhe "
    "com as gems e o gear postos: primeiro o que falta para os requisitos de Str/Dex/Int, a sobra em `atributos.sobra` "
    "(padrão Str, que dá vida).",
]


# ---------- parte pura ----------
def acts_from_quests(text: str) -> tuple:
    """Data/QuestRewards.lua -> ((nível, pontos acumulados), ...), na mesma conta de Modules/Build.lua."""
    acts = [[1, 0]]
    for body in re.findall(r"\{(.*?)\n\t\}", text, re.S):
        get = lambda k: (re.search(r'\["%s"\] = "?([^",\n]*)"?' % k, body) or [None, None])[1]
        points = get("questPoints")
        if not points:
            continue
        act = int(get("Act")) + (3 if get("Type") == "Cruel" else 0) + 1
        level = int(float(get("AreaLevel") or 0))
        while len(acts) < act:
            acts.append(None)
        if acts[act - 1] is None:
            acts[act - 1] = [level, int(points) + (acts[act - 2] or [0, 0])[1]]
        else:
            acts[act - 1][1] += int(points)
            acts[act - 1][0] = max(acts[act - 1][0], level)
    return tuple((a, b) for a, b in (x for x in acts if x))


def load_acts() -> tuple:
    """Tabela (nível, pontos de missão) do PoB instalado, ou a cópia local."""
    try:
        found = acts_from_quests(data.data_file("QuestRewards.lua").read_text(encoding="utf-8"))
    except Exception:
        return ACTS_FALLBACK
    return found if len(found) >= 4 else ACTS_FALLBACK


def act_index(level: int, acts=ACTS_FALLBACK) -> int:
    """Ato (1-based, na ordem de nível) estimado pelo nível: quantos níveis de ato o personagem já alcançou."""
    return max(1, sum(1 for lvl, _q in sorted(acts) if lvl <= level))


def quest_points(level: int, acts=ACTS_FALLBACK) -> int:
    return max((q for lvl, q in acts if lvl <= level), default=0)


def passive_points(level: int, acts=ACTS_FALLBACK) -> int:
    return level - 1 + quest_points(level, acts)


def resistance_penalty(level: int, acts=ACTS_FALLBACK) -> int:
    """Penalidade da faixa pelo nível (RESIST_PENALTY). `acts` fica pela assinatura antiga; não é usado."""
    return [pen for lvl, pen in RESIST_PENALTY if level >= lvl][-1]


def stage_config(level: int, acts=ACTS_FALLBACK) -> dict:
    return bench.enemy_config(level, resistancePenalty=resistance_penalty(level, acts))


def safe_name(name: str) -> str:
    return re.sub(r"[^\w\-. ]+", "_", str(name or "")).strip()


def stage_filename(level: int, motivo: str | None = None) -> str:
    if motivo is None:
        return f"L{level}.xml"
    return f"L{level} respec - {safe_name(motivo) or 'respec'}.xml"



def ascendancy_costs(lab, cls: str, asc: str | None, fixed: set, ordem: list[int]) -> dict[int, int]:
    """Quanto cada nó de ascendência custa para o PoB, alocando-os na ordem (CountAllocNodes). Um nó que o PoB não
    conta (Weapon Mastery grátis do Manifold Master, 1.0) custa 0 e não entra no corte por pontos de ascensão."""
    costs, before, current = {}, 0, set(fixed)
    for nid in ordem:
        current.add(nid)
        try:
            lab.set_nodes(cls, current, asc)
            now = int((lab.tree_context().get("counts") or {}).get("ascendancy") or 0)
        except Exception:
            now = before + 1
        costs[nid] = max(0, now - before)
        before = now
    return costs


def ascendancy_cut(ordem: list[int], costs: dict[int, int], budget: int) -> list[int]:
    """Os nós de ascendência da ordem que cabem em `budget` pontos (custo acumulado; nós de custo 0 vêm de graça)."""
    out, spent = [], 0
    for nid in ordem:
        cost = costs.get(nid, 1)
        if spent + cost > budget:
            break
        out.append(nid)
        spent += cost
    return out


def nodes_for(base, ordem, budget: int) -> list[int]:
    """Nós de uma etapa: os sem ordem conhecida primeiro, depois a ordem de alocação; corta no orçamento."""
    seen, out = set(), []
    for n in list(base) + list(ordem):
        if n not in seen:
            seen.add(n)
            out.append(n)
    return out[:max(0, int(budget))]


def _gem(g) -> tuple[str, int | None]:
    if isinstance(g, str):
        name, quality = g, None
    elif isinstance(g, dict):
        name, quality = g.get("name"), g.get("quality")
    elif isinstance(g, (list, tuple)) and g and isinstance(g[0], str):
        name, quality = g[0], g[1] if len(g) > 1 else None
    else:
        raise ValueError(f"gem inválida: {g!r}. Use nome, [nome, qualidade] ou {{name, quality}}.")
    name = str(name or "").strip()
    if not name:
        raise ValueError("gem sem nome")
    return name, (int(quality) if quality not in (None, "") else None)


def parse_gems(raw) -> list[list[tuple[str, int | None]]]:
    """gems do pedido -> grupos de (nome, qualidade).

    Grupos: [["Wolf Pack", "Feeding Frenzy I", ["Hulking Minions", 20]], ["Herald of Ice"]]. Uma lista só de
    nomes (ou de {name, quality}) é um grupo. A primeira gem de cada grupo é a skill ativa; o nível vem do nível
    da etapa.
    """
    if not isinstance(raw, list) or not raw:
        raise ValueError("gems deve ser uma lista de grupos (listas de gems) ou uma lista de nomes (um grupo)")
    groups = [raw] if all(isinstance(g, (str, dict)) for g in raw) else raw
    out = []
    for group in groups:
        if not isinstance(group, (list, tuple)) or not group:
            raise ValueError(f"grupo inválido: {group!r}")
        out.append([_gem(g) for g in group])
    return out


def _tier(name: str) -> int | None:
    try:
        return (data.gem_info(name) or {}).get("tier")
    except Exception:
        return None


def gem_plan(groups, char_level: int, levels_of=None, tier_of=None) -> list[list[dict]]:
    """Nível de cada gem numa etapa: o maior que o nível do personagem permite (0 = ainda não liberada).

    A skill ativa (primeira gem do grupo) só existe quando esse nível alcança o tier dela: no PoE 2 ela é cortada
    de uma gema bruta do nível do tier (Wolf Pack, tier 8, só a partir do personagem nível 26).
    """
    levels_of = levels_of or data.gem_levels
    tier_of = tier_of or _tier
    plan = []
    for group in groups:
        rows = []
        for i, (name, quality) in enumerate(group):
            table = levels_of(name)
            lvl = gem_level(char_level, table)
            tier = tier_of(name) if i == 0 else None
            rows.append({"name": name, "quality": quality, "level": lvl, "tier": tier,
                         "liberada": lvl >= 1 and not (tier and lvl < tier), "libera": unlock_level(table, tier)})
        plan.append(rows)
    return plan


def unlock_level(table: dict | None, tier: int | None = None) -> int:
    """Nível de personagem que libera a gem: o do nível 1 dela, ou, para skill ativa com tier, o do nível de gem
    igual ao tier (a gema bruta precisa alcançá-lo). Sem tabela, a usual do motor."""
    need = max(1, int(tier or 1))
    if table:
        reqs = [req for lvl, req in table.items() if isinstance(req, int) and int(lvl) >= need]
        return max(1, min(reqs)) if reqs else 100
    return next((lv for lv in range(1, 101) if gem_level(lv) >= need), 100)


def xml_gems(xml: str) -> list[list[tuple[str, int | None]]]:
    """Grupos de gems do XML da sessão (sem os concedidos por item ou nó): (nome, qualidade) na ordem do PoB."""
    out = []
    for attrs, block in re.findall(r"<Skill\b([^>]*)>(.*?)</Skill>", xml, re.S):
        if re.search(r'\bsource="[^"]+"', attrs):
            continue
        gems = []
        for tag in re.findall(r"<Gem\b[^>]*>", block):
            name = re.search(r'nameSpec="([^"]*)"', tag)
            quality = re.search(r'quality="(\d+)"', tag)
            if name and name.group(1):
                q = int(quality.group(1)) if quality else 0
                gems.append((name.group(1), q or None))
        if gems:
            out.append(gems)
    return out


def xml_items(xml: str) -> list[dict]:
    """Itens equipados no conjunto ativo: {slot, nome, base, raridade, texto}."""
    items = {}
    for m in re.finditer(r'<Item\b([^>]*)>(.*?)</Item>', xml, re.S):
        item_id = re.search(r'\bid="(\d+)"', m.group(1))
        lines = [l.strip() for l in re.sub(r"<[^>]+>", "", m.group(2)).replace("&apos;", "'").splitlines() if l.strip()]
        if not lines or not item_id:
            continue
        rarity = lines[0].split(":", 1)[-1].strip().upper() if lines[0].lower().startswith("rarity") else ""
        body = lines[1:] if rarity else lines
        name = body[0] if body else ""
        base = body[1] if rarity in ("RARE", "UNIQUE", "RELIC") and len(body) > 1 else name
        items[item_id.group(1)] = {"nome": name, "base": base, "raridade": rarity, "texto": "\n".join(lines)}
    active = re.search(r'<Items\b[^>]*activeItemSet="(\d+)"', xml)
    sets = [(re.search(r'\bid="(\d+)"', attrs), body) for attrs, body in re.findall(r'<ItemSet\b([^>]*)>(.*?)</ItemSet>', xml, re.S)]
    chosen = next((body for sid, body in sets if sid and (not active or sid.group(1) == active.group(1))),
                  sets[0][1] if sets else "")
    out = []
    for tag in re.findall(r"<Slot\b[^>]*>", chosen):
        slot, item_id = re.search(r'\bname="([^"]+)"', tag), re.search(r'\bitemId="(\d+)"', tag)
        if slot and item_id and item_id.group(1) != "0" and item_id.group(1) in items and "Socket" not in slot.group(1):
            out.append({"slot": slot.group(1), **items[item_id.group(1)]})
    return out


# Regex para a busca de itens nos vendedores (o PoE 2 aceita regex no campo de busca; limite de 250 caracteres
# [VERIFY in game]). Cada par é (padrão sobre a linha do mod, token curto que aparece no texto do item na loja); a
# ordem é a prioridade quando a regex estoura o limite.
VENDOR_REGEX_MAX = 250   # limite da busca de itens do PoE 2 (poe2.re, patch 0.5.5.10, conferido em 2026-12-06)
# Tokens no estilo do poe2.re: curtos mas presos ao texto do afixo, para não acender o que não é o afixo. "phys" acendia
# toda arma (a linha base "Physical Damage: 6-11"), "life" todo frasco (Medium Life Flask), "iron" todo Iron. Regras:
# `\d.+m life` exige um número antes (afixo "+29 to maximum Life", não o frasco); `to \d+ ph` é o "Adds X to Y Physical"
# (não a linha base); "re res" é "Fire Resistance". A busca aceita regex, `|`, `\d`, grupos e `!` para excluir; a string
# vai entre aspas (guia de regex do Lolcohol, Mobalytics 2026-06-11; poe2.re gera assim). [VERIFY in game]
VENDOR_TOKENS = (
    (r"level of all .*skills", "vel of all"),
    (r"adds \d+ to \d+ physical", r"to \d+ ph"),
    (r"increased physical damage", "d phys"),
    (r"as mana", "as mana"),
    (r"as life", "as life"),
    (r"\+\d+ to armour", "to armour"),
    (r"increased armour", "d armour"),
    (r"maximum life", r"\d.+m life"),
    (r"maximum mana", r"\d.+m mana"),
    (r"mana regeneration", "regen"),
    (r"fire resistance", "re res"),
    (r"cold resistance", "ld res"),
    (r"lightning resistance", "ng res"),
    (r"chaos resistance", "os res"),
    (r"all elemental resistances", "l ele"),
    (r"to strength", "o str"),
    (r"to dexterity", "o dex"),
    (r"to intelligence", "o int"),
    (r"to all attributes", "all att"),
    (r"attack speed", "ck spe"),
    (r"movement speed", "ent sp"),
    (r"accuracy rating", "accur"),
    (r"to evasion rating", "to evas"),
    (r"increased evasion", "d evas"),
    (r"maximum energy shield", "m energy"),
    (r"spirit", "spirit"),
)
_ITEM_HEADER = ("item level", "implicits", "rarity", "sockets", "rune:", "quality:", "levelreq", "armour:", "evasion:", "energy shield:")


def explicit_mods(texto: str) -> list[str]:
    """Linhas de mod explícito do texto de um item (sem cabeçalho e sem os implícitos declarados em 'Implicits: N')."""
    lines = [l.strip() for l in str(texto or "").splitlines() if l.strip()]
    out, skip, started = [], 0, False
    for line in lines:
        low = line.lower()
        if low.startswith("implicits:"):
            try:
                skip = int(low.split(":", 1)[1])
            except ValueError:
                skip = 0
            started = True
            continue
        if not started or low.startswith(_ITEM_HEADER):
            continue
        if skip:
            skip -= 1
            continue
        out.append(line)
    return out


def vendor_base_token(base: str, slot: str = "") -> str:
    """Nome da base como aparece na loja ("Hunting Spear (Weapon 1)" é o nome do plano, não da loja). Nome inteiro: a
    primeira palavra ("iron", "tower") acendia toda base parecida."""
    return re.sub(r"\s*\([^)]*\)\s*$", "", str(base or "").strip().lower())


def vendor_regex(items: list[dict], limit: int = VENDOR_REGEX_MAX) -> str:
    """Regex da busca dos vendedores para o gear de uma etapa: bases das armas, tokens dos afixos (VENDOR_TOKENS) e as
    outras bases, sem repetição, cortada no limite sem partir token. Itens como os de xml_items: {slot, base, nome, texto}."""
    weapons, others, affixes = [], [], []
    for it in items:
        base = str(it.get("base") or it.get("nome") or "").strip()
        slot = str(it.get("slot") or "")
        if base:
            (weapons if slot.startswith("Weapon") else others).append(vendor_base_token(base, slot))
        for line in explicit_mods(it.get("texto") or ""):
            low = line.lower()
            for pattern, token in VENDOR_TOKENS:
                if re.search(pattern, low):
                    affixes.append(token)
                    break
    return _join_tokens(weapons + affixes + others, limit)


def _join_tokens(tokens, limit: int) -> str:
    """Junta tokens com `|` entre aspas (a busca do jogo pede aspas em volta da regex), sem repetição, cortando no
    limite sem partir token; vazio sem tokens."""
    regex, seen = "", set()
    for token in tokens:
        if not token or token in seen:
            continue
        candidate = token if not regex else f"{regex}|{token}"
        if len(candidate) + 2 > limit:
            break
        seen.add(token)
        regex = candidate
    return f'"{regex}"' if regex else ""


def vendor_affix_regex(items: list[dict], limit: int = VENDOR_REGEX_MAX) -> str:
    """Regex mais larga para caçar upgrade: só os tokens dos afixos (VENDOR_TOKENS) que o gear da etapa pede, sem as
    bases. Acha qualquer item da loja com vida, resistência ou atributo que o plano quer."""
    affixes = []
    for it in items:
        for line in explicit_mods(it.get("texto") or ""):
            low = line.lower()
            for pattern, token in VENDOR_TOKENS:
                if re.search(pattern, low):
                    affixes.append(token)
                    break
    return _join_tokens(affixes, limit)


def with_notes(xml: str, text: str) -> str:
    """Grava `text` em <Notes> do XML do PoB (substitui o que havia)."""
    escaped = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    pattern = r"<Notes\s*/>|<Notes>.*?</Notes>"
    if re.search(pattern, xml, re.S):
        return re.sub(pattern, lambda m: f"<Notes>{escaped}</Notes>", xml, count=1, flags=re.S)
    return xml.replace("</PathOfBuilding2>", f"<Notes>{escaped}</Notes></PathOfBuilding2>", 1)


def stage_notes(level: int, regex: str, respec: str | None = None) -> str:
    title = f"L{level}" + (f" respec - {respec}" if respec else "")
    if not regex:
        return f"{title}: sem gear planejada nesta etapa, sem regex de vendedor."
    return (f"{title}: regex para a busca nos vendedores (bases e afixos do gear desta etapa, até {VENDOR_REGEX_MAX} "
            f"caracteres; cole no campo de busca da loja):\n{regex}")


def _fmt(v) -> str:
    if isinstance(v, float):
        return f"{v:,.1f}".replace(",", " ")
    return str(v)


def render_md(name: str, class_name: str, ascendancy: str, stages: list[dict], notas=APROXIMACOES) -> str:
    """etapas.md: o que mudou em cada etapa e os números medidos nela."""
    lines = [f"# {name}", "", f"Classe: {class_name}" + (f" ({ascendancy})" if ascendancy else "") +
             f". Etapas: {', '.join(s['arquivo'] for s in stages)}.", ""]
    for s in stages:
        title = f"L{s['level']}" + (f" respec - {s['respec']}" if s.get("respec") else "")
        lines += [f"## {title}", "", f"Arquivo: `{s['arquivo']}`. Inimigo nível {s['config']['enemyLevel']}, "
                  f"penalidade de resistência {s['config']['resistancePenalty']}.",
                  f"Pontos: {s['pontos']['usados']} de {s['pontos']['disponiveis']} disponíveis"
                  + (f", {s['pontos']['cortados']} do plano fora do orçamento" if s['pontos'].get("cortados") else "")
                  + (f"; ascendência: {s['pontos']['ascendencia']} nós" if s['pontos'].get("ascendencia") else "") + ".", ""]
        if s.get("respec"):
            lines += [f"Motivo: {s['respec']}.", ""]
        if s.get("gargalo"):
            g = s["gargalo"]
            lines += [f"Gargalo: {g['tipo']}" + (f" ({g['nota']})" if g.get("nota") else "")
                      + ". O próximo upgrade mira nele.", ""]
        if s.get("portao"):
            g = s["portao"]
            lines += [f"Portão: {g['estado']}" + (f" ({g['nota']})" if g.get("nota") else "")
                      + (". A skill final ainda não funciona aqui." if g["estado"] == "não fecha" else "."), ""]
        lines += ["Gems:", ""]
        for i, group in enumerate(s["gems"], 1):
            parts = [f"{g['name']} {g['level']}" + (f"/{g['quality']}q" if g.get("quality") else "")
                     + (f" (libera no L{g['libera']})" if (g.get("libera") or 1) > 1 else "") if g["liberada"]
                     else f"~~{g['name']}~~ (" + (f"libera no L{g['libera']}, " if g.get("libera") else "")
                     + (f"tier {g['tier']}, gema bruta acima do nível {s['level']}" if g.get("tier")
                        else f"nível mínimo acima de {s['level']}") + ")" for g in group]
            lines.append(f"- grupo {i}: " + ", ".join(parts))
        lines.append("")
        if s.get("nos_removidos"):
            lines += ["Nós que saem: " + ", ".join(s["nos_removidos"]) + ".", ""]
        lines += ["Nós novos: " + (", ".join(s["nos_novos"]) if s["nos_novos"] else "nenhum") + ".", ""]
        if s.get("conjunto") == 2:
            lines += ["Conjunto de armas: 2º (Weapon 1 Swap / Weapon 2 Swap) empunhado na medição.", ""]
        if s.get("atributos"):
            a = s["atributos"]
            lines += [f"Nós de atributo (+{a['valor']}): " + ", ".join(f"{a[k]} em {k}" for k in ATTRIBUTES if a[k])
                      + f" (requisitos primeiro, sobra em {a['sobra']})" + (f"; faltam {a['faltam']} para os requisitos" if a["faltam"] else "") + ".", ""]
        if s.get("gear"):
            lines += ["Gear:", ""] + [f"- {g['slot']}: {g['nome']}" + (f" ({g['base']})" if g['base'] != g['nome'] else "")
                                       + (f" · degrau {g['degrau']}" if g.get("degrau") else "") + (f" · {g['nota']}" if g.get("nota") else "")
                                       for g in s["gear"]] + [""]
            for g in s["gear"]:
                mods = [l for l in str(g.get("texto") or "").splitlines()[2:] if not l.startswith(("Item Level", "Implicits", "Rarity"))]
                if mods:
                    lines += [f"  - {g['slot']}: " + " / ".join(mods[:8])]
            lines.append("")
        if s.get("regex_vendedor"):
            lines += [f"Regex para a busca nos vendedores (bases e afixos desta etapa, até {VENDOR_REGEX_MAX} caracteres): "
                      f"`{s['regex_vendedor']}`", ""]
        if s.get("antes") is not None:
            keys = sorted(set(s["antes"]) | set(s["stats"]))
            lines += ["| Stat | Antes | Depois |", "|---|---|---|"]
            lines += [f"| {k} | {_fmt(s['antes'].get(k, '-'))} | {_fmt(s['stats'].get(k, '-'))} |" for k in keys]
        else:
            lines += ["| Stat | Valor |", "|---|---|"] + [f"| {k} | {_fmt(v)} |" for k, v in s["stats"].items()]
        if s.get("minion"):
            lines += ["", "Minion da skill principal (um minion): " + ", ".join(f"{k} {_fmt(v)}" for k, v in s["minion"].items())]
        if s.get("avisos"):
            lines += [""] + [f"- Aviso: {a}" for a in s["avisos"]]
        lines.append("")
    lines += ["## Aproximações", ""] + [f"- {n}" for n in notas] + [""]
    return "\n".join(lines)


ATTRIBUTES = ("Str", "Dex", "Int")
ATTRIBUTE_SURPLUS = "Str"  # padrão da sobra: Str dá vida no PoE 2 (+2 por ponto no PoB 0.5) [VERIFY in game]
ATTRIBUTE_NODE_VALUE = 5   # "+5 to any Attribute"; lido do texto do nó quando o PoB o expõe


def parse_attributes(raw) -> str:
    """`atributos`: "Str" | "Dex" | "Int" ou {"sobra": ...}: para onde vão os nós "+5" que sobram dos requisitos."""
    if raw is None:
        return ATTRIBUTE_SURPLUS
    value = raw.get("sobra", ATTRIBUTE_SURPLUS) if isinstance(raw, dict) else raw
    value = str(value).strip().capitalize()[:3]
    if value not in ATTRIBUTES:
        raise ValueError(f"atributos.sobra deve ser Str, Dex ou Int, não {raw!r}")
    return value


def node_value(node: dict) -> int:
    """Valor de um nó de atributo pelo texto ("+5 to any Attribute"); ATTRIBUTE_NODE_VALUE sem texto."""
    for s in node.get("stats") or []:
        m = re.match(r"\+(\d+) to any Attribute", str(s))
        if m:
            return int(m.group(1))
    return ATTRIBUTE_NODE_VALUE


def attribute_choice(have: dict, n_nodes: int, sobra: str = ATTRIBUTE_SURPLUS, value: int = ATTRIBUTE_NODE_VALUE) -> dict:
    """Divide os nós "+5 to any Attribute" alocados: primeiro cobre o que falta para ReqStr/ReqDex/ReqInt (na ordem do
    maior déficit), a sobra vai para `sobra`. `faltam` = nós que ainda seriam precisos para fechar os requisitos."""
    deficit = {a: max(0, math.ceil((float(have.get("Req" + a) or 0) - float(have.get(a) or 0)) / value)) for a in ATTRIBUTES}
    out = {a: 0 for a in ATTRIBUTES}
    left = n_nodes
    for a in sorted(ATTRIBUTES, key=lambda a: -deficit[a]):
        out[a] = min(deficit[a], left)
        left -= out[a]
    out[sobra] += left
    return {**out, "sobra": sobra, "faltam": sum(deficit.values()) - (n_nodes - left), "valor": value}


def parse_gear(raw) -> dict[int, list[dict]]:
    """gear do pedido: {nível: [{slot, text, degrau?, nota?}]} -> {int: [dict]}; vazio = gear da sessão."""
    out = {}
    if not raw:
        return out
    if not isinstance(raw, dict):
        raise ValueError('gear deve ser {"15": [{"slot": "Ring 1", "text": "...", "degrau": "2"}], ...}')
    for level, rows in raw.items():
        try:
            lvl = int(level)
        except (TypeError, ValueError):
            raise ValueError(f"gear: nível inválido {level!r}")
        if not isinstance(rows, list):
            raise ValueError(f"gear[{level}] deve ser uma lista de itens")
        clean = []
        for r in rows:
            if not isinstance(r, dict) or not str(r.get("slot") or "").strip() or not str(r.get("text") or "").strip():
                raise ValueError(f"gear[{level}]: cada item precisa de slot e text")
            clean.append({"slot": str(r["slot"]).strip(), "text": str(r["text"]), "degrau": str(r.get("degrau") or ""),
                          "nota": str(r.get("nota") or "")})
        out[lvl] = clean
    return out


def parse_levels(raw) -> set[int]:
    """`conjunto2` do pedido: um nível ou uma lista de níveis -> set[int]; vazio = nenhuma etapa."""
    if raw in (None, "", [], {}):
        return set()
    if isinstance(raw, (int, str)):
        raw = [raw]
    if not isinstance(raw, (list, tuple)):
        raise ValueError("conjunto2 deve ser uma lista de níveis, ex.: [15, 22]")
    out = set()
    for x in raw:
        try:
            level = int(x)
        except (TypeError, ValueError):
            raise ValueError(f"conjunto2: nível inválido {x!r}") from None
        if not 1 <= level <= 100:
            raise ValueError(f"conjunto2: nível inválido {level}")
        out.add(level)
    return out


def parse_config(raw) -> dict[int, dict]:
    """config do pedido -> {nível: {input: valor}}. Um dicionário simples vale desde o nível 1; com chaves
    numéricas ({"1": {...}, "24": {...}}) cada bloco vale do seu nível em diante (config honesta por etapa)."""
    if not isinstance(raw, dict) or not raw:
        return {}
    if all(str(k).isdigit() for k in raw):
        out = {}
        for k, v in raw.items():
            if not isinstance(v, dict):
                raise ValueError(f"config[{k}] deve ser um dicionário de inputs")
            out[int(k)] = v
        return out
    return {1: raw}


# O que segura a build naquela etapa; o próximo upgrade mira nele (josiahyeet, 2026-12-08: com dano sobrando, o
# upgrade vai para clear ou defesa, não para mais dano).
BOTTLENECKS = ("clear", "chefe", "velocidade", "defesa", "sustentação")


def parse_bottlenecks(raw) -> dict[int, dict]:
    """gargalos do pedido -> {nível: {tipo, nota}}. Aceita {"30": "chefe: falta dano em alvo único"} ou
    {"30": {"tipo": "chefe", "nota": "..."}}; cada um vale do seu nível em diante."""
    if raw in (None, "", {}, []):
        return {}
    if not isinstance(raw, dict):
        raise ValueError('gargalos deve ser {nível: "tipo: nota"}, tipo um de ' + ", ".join(BOTTLENECKS))
    out = {}
    for k, v in raw.items():
        if not str(k).isdigit() or not 1 <= int(k) <= 100:
            raise ValueError(f"gargalos: nível inválido {k!r}")
        if isinstance(v, dict):
            tipo, nota = str(v.get("tipo") or ""), str(v.get("nota") or "")
        else:
            tipo, _, nota = str(v or "").partition(":")
        tipo = tipo.strip().casefold()
        if tipo == "sustentacao":
            tipo = "sustentação"
        if tipo not in BOTTLENECKS:
            raise ValueError(f"gargalos[{k}]: tipo {tipo!r} desconhecido; use um de " + ", ".join(BOTTLENECKS))
        out[int(k)] = {"tipo": tipo, "nota": nota.strip()}
    return out


def bottleneck_at(plan: dict[int, dict], level: int) -> dict | None:
    """Gargalo vigente numa etapa: o do maior nível <= level."""
    keys = [k for k in plan if k <= level]
    return plan[max(keys)] if keys else None


# Portão (autor, 2026-12-09, método do josiahyeet): a condição sim/não que a interação precisa cumprir. Etapa em que
# ele não fecha não usa a skill final; o juiz avisa ("Portão: não fecha" no etapas.md).
GATE_STATES = ("fecha", "não fecha")


def parse_gates(raw) -> dict[int, dict]:
    """portao do pedido -> {nível: {estado, nota}}. Aceita {"15": "não fecha: sem Raging Spirits"} ou
    {"20": {"estado": "fecha", "nota": "..."}}; cada um vale do seu nível em diante."""
    if raw in (None, "", {}, []):
        return {}
    if not isinstance(raw, dict):
        raise ValueError('portao deve ser {nível: "fecha|não fecha: nota"}')
    out = {}
    for k, v in raw.items():
        if not str(k).isdigit() or not 1 <= int(k) <= 100:
            raise ValueError(f"portao: nível inválido {k!r}")
        if isinstance(v, dict):
            estado, nota = str(v.get("estado") or ""), str(v.get("nota") or "")
        else:
            estado, _, nota = str(v or "").partition(":")
        estado = estado.strip().casefold().replace("nao ", "não ")
        if estado not in GATE_STATES:
            raise ValueError(f"portao[{k}]: estado {estado!r} desconhecido; use fecha ou não fecha")
        out[int(k)] = {"estado": estado, "nota": nota.strip()}
    return out


def config_at(plan: dict[int, dict], level: int) -> dict:
    """Inputs vigentes numa etapa: todos os blocos de nível <= level, o mais recente por chave."""
    merged = {}
    for lvl in sorted(plan):
        if lvl <= level:
            merged.update(plan[lvl])
    return merged


def gear_at(plan: dict[int, list[dict]], level: int) -> list[dict]:
    """Itens vigentes numa etapa: o mais recente por slot entre os níveis <= level."""
    chosen = {}
    for lvl in sorted(plan):
        if lvl <= level:
            for r in plan[lvl]:
                chosen[r["slot"]] = r
    return list(chosen.values())


def parse_respecs(raw, known_ids) -> list[dict]:
    out = []
    for r in raw or []:
        if not isinstance(r, dict) or r.get("level") in (None, ""):
            raise ValueError('cada respec precisa de {level, remove?:[ids], add?:[ids], skills?:[...], motivo?}')
        level = int(r["level"])
        remove = [int(x) for x in r.get("remove") or []]
        add = [int(x) for x in r.get("add") or []]
        unknown = sorted(x for x in add if x not in known_ids)
        if unknown:
            raise ValueError(f"respec L{level}: nós desconhecidos em add: {unknown[:10]}")
        out.append({"level": level, "remove": remove, "add": add,
                    "skills": parse_gems(r["skills"]) if r.get("skills") else None,
                    "gear": parse_gear({level: r["gear"]}).get(level, []) if r.get("gear") else [],
                    "select": r.get("select") if isinstance(r.get("select"), dict) else None,
                    "motivo": str(r.get("motivo") or "respec").strip() or "respec"})
    return sorted(out, key=lambda r: r["level"])


def second_weapon_set(xml: str, on: bool = True) -> str:
    """O mesmo XML com o segundo conjunto de armas empunhado (`useSecondWeaponSet` do ItemSet e do Items). O PoB 2 só
    calcula com um conjunto por vez; no jogo cada skill usa o conjunto a que está presa e a troca é automática.
    Sem o atributo no XML (export antigo), ele entra no <Items>."""
    value = "true" if on else "false"
    if 'useSecondWeaponSet="' in xml:
        return re.sub(r'useSecondWeaponSet="[^"]*"', f'useSecondWeaponSet="{value}"', xml)
    return re.sub(r"<Items\b", f'<Items useSecondWeaponSet="{value}"', xml, count=1)


def best_active(lab, group: int, tries: int = 3) -> int:
    """Skill ativa do grupo com mais TotalDPS (1 se nenhuma der dano). Grupo com meta gem (Spell Totem + Arc): a skill
    que o totem lança é a 2ª ativa; a 1ª é o próprio totem."""
    best, best_dps = 1, 0.0
    for act in range(1, tries + 1):
        try:
            lab.select(group, active=act)
            dps = float(lab.stats(["TotalDPS"]).get("TotalDPS") or 0)
        except Exception:
            continue
        if dps > best_dps:
            best, best_dps = act, dps
    return best


def active_only(xml: str) -> str:
    """Só o loadout ativo de um XML do PoB: o Spec, o SkillSet, o ItemSet e o ConfigSet ativos, e só os itens que
    eles usam. Um export com vários loadouts (guia, personagem) senão leva todos para as etapas e para o merge."""
    root = ET.fromstring(xml)
    tree, skills, items, config = root.find("Tree"), root.find("Skills"), root.find("Items"), root.find("Config")

    def keep_one(parent, tag, attr, by_index=False):
        if parent is None:
            return None
        sets = parent.findall(tag)
        if not sets:
            return None
        want = str(parent.get(attr) or "1")
        if by_index:  # activeSpec é a posição do Spec (1-based), não um id
            chosen = sets[min(max(int(want) - 1, 0), len(sets) - 1)] if want.isdigit() else sets[0]
        else:
            chosen = next((x for x in sets if x.get("id") == want), sets[0])
        for x in sets:
            if x is not chosen:
                parent.remove(x)
        parent.set(attr, "1")
        if not by_index:
            chosen.set("id", "1")
        return chosen

    spec = keep_one(tree, "Spec", "activeSpec", by_index=True)
    keep_one(skills, "SkillSet", "activeSkillSet")
    item_set = keep_one(items, "ItemSet", "activeItemSet")
    keep_one(config, "ConfigSet", "activeConfigSet")
    if items is not None and (item_set is not None or spec is not None):
        used = {el.get("itemId") for el in items.iter("Slot") if el.get("itemId")}  # inclui XML sem ItemSet
        used |= {el.get("itemId") for el in (spec.iter() if spec is not None else []) if el.get("itemId")}
        for item in items.findall("Item"):
            if item.get("id") not in used:
                items.remove(item)
    return ET.tostring(root, encoding="unicode")


def shift_gem_blocks(raw, levels_of=None, tier_of=None) -> tuple[dict | None, list[str]]:
    """gems {nível: grupos} -> ({nível efetivo: grupos}, avisos); (None, []) quando gems não é um plano por nível.

    Cada bloco vale do seu nível em diante (links por etapa). A troca de skill acontece quando a skill principal
    do bloco (primeira gem do primeiro grupo) libera, nunca antes: um bloco pedido abaixo disso sobe para o nível
    de liberação (no PoE 2, o nível em que a gema bruta alcança o tier da skill).
    """
    if not (isinstance(raw, dict) and raw and all(str(k).isdigit() for k in raw)):
        return None, []
    blocks = {int(k): parse_gems(v) for k, v in raw.items()}
    shifted, avisos = {}, []
    for key in sorted(blocks):
        main = blocks[key][0][0][0]
        unlock = gem_plan([[(main, None)]], 100, levels_of, tier_of)[0][0]["libera"]
        at = max(key, unlock)
        if at != key:
            avisos.append(f"bloco L{key}: {main} só libera no L{unlock}; a troca foi para o L{unlock}")
        shifted[at] = blocks[key]
    return shifted, avisos


def swap_notice(gems_by_level: dict, level: int) -> str:
    """Aviso da etapa em que um bloco de gems entra: troca de skill ou só de links/grupos."""
    keys = sorted(gems_by_level)
    main, before = gems_by_level[level][0][0][0], gems_by_level[keys[keys.index(level) - 1]][0][0][0]
    return (f"troca de skill: {main} entra neste nível (quando libera)" if main != before
            else f"troca de gems: {main} continua, links e grupos mudam neste nível")


def merge_loadouts(stages: list[tuple[str, str]], notes: str = "") -> str:
    """Um XML do PoB com um loadout por etapa: Spec, SkillSet, ItemSet e ConfigSet com o mesmo título.

    O PoB agrupa os conjuntos pelo título (menu Loadouts); o nível do personagem é um só por arquivo
    (fica o da última etapa) e vai anotado em Notes para o jogador ajustar ao trocar de loadout.
    """
    if not stages:
        raise ValueError("nenhuma etapa para juntar")
    root = ET.fromstring(active_only(stages[-1][1]))
    tree, skills, items, config = root.find("Tree"), root.find("Skills"), root.find("Items"), root.find("Config")
    for parent, tags in ((tree, ("Spec",)), (skills, ("SkillSet",)), (items, ("Item", "ItemSet")), (config, ("ConfigSet",))):
        if parent is not None:
            for child in [c for c in parent if c.tag in tags]:
                parent.remove(child)
    offset = 0
    for index, (title, xml) in enumerate(stages, 1):
        stage = ET.fromstring(active_only(xml))
        ids = {}
        stage_items = stage.find("Items")
        if stage_items is not None:
            for item in stage_items.findall("Item"):
                old = int(item.get("id") or 0); ids[old] = old + offset
        spec = stage.find("Tree/Spec")
        if spec is not None and tree is not None:
            spec = copy.deepcopy(spec); spec.set("title", title)
            for el in spec.iter():  # joias ficam em Spec/Sockets com o id do item
                if "itemId" in el.attrib:
                    el.set("itemId", str(ids.get(int(el.get("itemId") or 0), 0)))
            tree.append(spec)
        skill_set = stage.find("Skills/SkillSet")
        if skill_set is not None and skills is not None:
            skill_set = copy.deepcopy(skill_set); skill_set.set("id", str(index)); skill_set.set("title", title); skills.append(skill_set)
        if stage_items is not None and items is not None:
            for item in stage_items.findall("Item"):
                old = int(item.get("id") or 0)
                item = copy.deepcopy(item); item.set("id", str(ids[old])); items.append(item)
            item_set = stage_items.find("ItemSet")
            if item_set is not None:
                item_set = copy.deepcopy(item_set); item_set.set("id", str(index)); item_set.set("title", title)
                for slot in item_set.findall("Slot"):
                    old = int(slot.get("itemId") or 0)
                    slot.set("itemId", str(ids.get(old, 0)))
                items.append(item_set)
            offset += max(ids) if ids else 0
        config_set = stage.find("Config/ConfigSet")
        if config_set is not None and config is not None:
            config_set = copy.deepcopy(config_set); config_set.set("id", str(index)); config_set.set("title", title); config.append(config_set)
    n = str(len(stages))
    if tree is not None: tree.set("activeSpec", n)
    if skills is not None: skills.set("activeSkillSet", n)
    if items is not None: items.set("activeItemSet", n)
    if config is not None: config.set("activeConfigSet", n)
    if notes:
        note = root.find("Notes")
        if note is None:
            note = ET.SubElement(root, "Notes")
        note.text = notes
    return ET.tostring(root, encoding="unicode")


def loadout_notes(name: str, stages: list[dict]) -> str:
    lines = [f"{name}: um loadout por etapa (menu Loadouts do PoB). O nível do personagem é um só por arquivo:",
             "ajuste o nível ao trocar de loadout.", ""]
    for s in stages:
        title = f"L{s['level']}" + (f" respec - {s['respec']}" if s.get("respec") else "")
        st = s.get("stats") or {}
        mn = s.get("minion") or {}
        lines.append(f"{title}: nível {s['level']}, inimigo {s['config']['enemyLevel']}, resist {s['config']['resistancePenalty']}; "
                     f"DPS {st.get('CombinedDPS', '-')}" + (f" (minion {mn.get('TotalDPS')})" if mn.get("TotalDPS") else "")
                     + f", vida {st.get('Life', '-')}, ES {st.get('EnergyShield', '-')}")
        for i, group in enumerate(s.get("gems") or [], 1):
            parts = [f"{g['name']} (L{g.get('libera', 1)})" for g in group if g.get("liberada")]
            if parts and group[0].get("liberada"):  # skill ainda presa: o grupo não entra na etapa
                lines.append(f"  grupo {i}: " + ", ".join(parts))
        if s.get("regex_vendedor"):
            lines.append(f"  regex dos vendedores: {s['regex_vendedor']}")
    lines += ["", "(Lx) = nível do personagem em que a gem libera. Regex dos vendedores: bases e afixos do gear da etapa, "
              f"até {VENDOR_REGEX_MAX} caracteres, para colar na busca da loja."]
    return "\n".join(lines)


# ---------- motor ----------
def run(session: dict, params: dict, out_dir: Path, compact, pob_code) -> dict:
    """Grava `out_dir/<nome>/L<nível>.xml` (+ código do PoB) por etapa e `etapas.md`; devolve o resumo.

    A sessão volta ao estado anterior no fim.
    """
    from src.lab import judge  # import tardio: judge importa este módulo
    lab: Lab = session["lab"]
    cls, asc = session["class"], session["ascendancy"] or None
    levels = sorted({int(x) for x in (params.get("levels") or DEFAULT_LEVELS)})
    if not levels or levels[0] < 1 or levels[-1] > 100:
        raise ValueError("levels deve ter níveis entre 1 e 100")
    acts = load_acts()
    base_xml = lab.export_xml()
    # gems: grupos (valem em toda etapa) ou {nível: grupos}, cada bloco do seu nível em diante (links por etapa).
    gems_by_level, swaps = shift_gem_blocks(params.get("gems"))
    if gems_by_level:
        if params.get("etapa_na_troca", True):  # cada troca vira uma etapa própria (o jogador vê quando trocar)
            levels = sorted(set(levels) | {k for k in gems_by_level if k > 1 and levels[0] < k < levels[-1]})
        groups = gems_by_level[min(gems_by_level)]
    else:
        groups = parse_gems(params["gems"]) if params.get("gems") else xml_gems(base_xml)
    ctx = lab.tree_context()
    by_id = {n["id"]: n for n in ctx["nodes"]}
    allocated = [n["id"] for n in ctx["nodes"] if n["allocated"]]
    # Fixos em toda etapa, fora do orçamento: início da classe e da ascendência.
    fixed = {n for n in allocated if by_id[n].get("kind") in FIXED_KINDS}
    asc_all = [n for n in allocated if by_id[n].get("ascendancy") and n not in fixed]
    asc_ordem = [n for n in session.get("ordem") or [] if n in asc_all] + sorted(n for n in asc_all if n not in (session.get("ordem") or []))
    asc_cost = ascendancy_costs(lab, cls, asc, fixed, asc_ordem)  # nós grátis (Weapon Mastery do Manifold Master) custam 0
    ordem = [n for n in session.get("ordem") or [] if n in by_id and n not in fixed and n not in asc_all]
    base_nodes = sorted(n for n in allocated if n not in fixed and n not in ordem and n not in asc_all)
    respecs = parse_respecs(params.get("respecs"), by_id)
    levels = sorted(set(levels) | {r["level"] for r in respecs})
    selected = dict(session.get("selected") or {"group": 1, "part": None})
    items = xml_items(base_xml)
    gear_plan = parse_gear(params.get("gear"))
    config_plan = parse_config(params.get("config"))  # condições com produtor na build, por nível
    sobra = parse_attributes(params.get("atributos"))  # atributo dos nós "+5" que sobram depois dos requisitos
    set2_levels = parse_levels(params.get("conjunto2"))  # etapas medidas com o 2º conjunto de armas
    bottlenecks = parse_bottlenecks(params.get("gargalos"))  # o que segura a build em cada etapa
    gates = parse_gates(params.get("portao"))  # a interação existe nesta etapa?
    name = safe_name(params.get("name") or session["name"]) or "lab"
    folder = Path(out_dir) / name
    folder.mkdir(parents=True, exist_ok=True)

    def names(ids) -> list[str]:
        return [by_id[i]["name"] for i in ids if i in by_id]

    def build(level: int, motivo: str | None, previous_nodes: set, antes: dict | None) -> dict:
        avisos = [m for m in swaps if m.endswith(f"o L{level}")]
        if gems_by_level and level in gems_by_level and level > min(gems_by_level) and not motivo:
            avisos.append(swap_notice(gems_by_level, level))
        lab.load_xml(base_xml, session["name"])
        lab.set_level(level)
        config = {**stage_config(level, acts), **config_at(config_plan, level)}
        lab.config(config)
        budget = passive_points(level, acts)
        planned = nodes_for(base_nodes, ordem, 10 ** 6)
        nodes = nodes_for(base_nodes, ordem, budget)
        asc_nodes = ascendancy_cut(asc_ordem, asc_cost, judge.ascendancy_points(level))
        lab.set_nodes(cls, set(nodes) | fixed | set(asc_nodes), asc)
        # Pontos pelo que o PoB alocou de fato: nó desconectado da raiz depois do corte também é descartado.
        real = lab.allocated()
        dropped = [n for n in nodes + asc_nodes if n not in real]
        asc_nodes = [n for n in asc_nodes if n in real]
        if dropped:
            avisos.append(f"o PoB descartou {len(dropped)} nó(s) do plano (desconectados no corte): {', '.join(names(dropped)[:8])}")
            nodes = [n for n in nodes if n in real]
        for index in range(len(xml_groups(lab.export_xml())), 0, -1):
            try:
                lab.req("remove_skill", {"groupIndex": index})
            except Exception as exc:
                msg = str(exc).lower()
                if "not found" in msg:
                    continue
                # Grupos especiais (skill concedida por item ou nó) não saem; ficam em toda etapa.
                if "special" not in msg:
                    raise
                avisos.append(f"grupo {index} concedido por item/nó: mantido nesta etapa")
        stage_groups = (gems_by_level[max((k for k in gems_by_level if k <= level), default=min(gems_by_level))]
                        if gems_by_level else groups)
        plan = gem_plan(stage_groups, level)
        new_index = {}
        for gi, rows in enumerate(plan, 1):
            if not rows[0]["liberada"]:
                porque = (f"tier {rows[0]['tier']} pede gema bruta nível {rows[0]['tier']}" if rows[0].get("tier")
                          else "a skill exige nível acima")
                avisos.append(f"grupo {gi} ({rows[0]['name']}) fora da etapa L{level}: {porque}")
                continue
            gems = [(g["name"], g["level"]) + ((g["quality"],) if g.get("quality") else ()) for g in rows if g["liberada"]]
            new_index[gi] = lab.group(gems)
        if new_index:
            wanted = int(selected.get("group") or 1)
            group = new_index.get(wanted) or min(new_index.values())
            part = selected.get("part") if wanted in new_index else None
            active = best_active(lab, group) if selected.get("active") == "melhor" else int(selected.get("active") or 1)
            if part:
                lab.select_part(group, int(part), active=active)
            else:
                lab.select(group, active=active)
        stage_items = items
        if gear_plan:
            degraus = {}
            for row in gear_at(gear_plan, level):
                try:
                    lab.equip(row["slot"], row["text"])
                    degraus[row["slot"]] = row
                except Exception as exc:
                    avisos.append(f"gear {row['slot']} não equipada: {str(exc)[:100]}")
            stage_items = [{**g, "degrau": degraus.get(g["slot"], {}).get("degrau", ""), "nota": degraus.get(g["slot"], {}).get("nota", "")}
                           for g in xml_items(lab.export_xml())]
        conjunto = 2 if level in set2_levels else 1
        if conjunto == 2:
            lab.load_xml(second_weapon_set(lab.export_xml()), session["name"])
            avisos.append("medida com o 2º conjunto de armas empunhado (Weapon 1 Swap / Weapon 2 Swap): as skills presas ao "
                          "conjunto 1 não calculam nesta etapa")
        # Nós "+5 to any Attribute": o PoB só os conta com a escolha gravada no XML; sem ela valem zero. A escolha é feita
        # com as gems e o gear da etapa já postos: primeiro o que falta para os requisitos, a sobra em `sobra`.
        atributos = None
        attr_nodes = [n for n in nodes if by_id[n].get("is_attribute")]
        if attr_nodes:
            have = lab.stats(["Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt"])
            atributos = attribute_choice(have, len(attr_nodes), sobra, node_value(by_id[attr_nodes[0]]))
            split, start = {}, 0
            for attr in ATTRIBUTES:
                split[attr] = attr_nodes[start:start + atributos[attr]]
                start += atributos[attr]
            lab.attribute_override(split["Str"], split["Dex"], split["Int"])
            if atributos["faltam"]:
                tem = ", ".join(f"{a} {have.get(a) or 0:g}/{have.get('Req' + a) or 0:g}" for a in ATTRIBUTES)  # o PoB omite Req sem exigência
                avisos.append(f"{atributos['faltam']} nó(s) de atributo a menos do que os requisitos pedem ({tem} antes dos nós)")
        raw = lab.stats(FIELDS + DEFENCE_FIELDS + ["Spirit", "SpiritUnreserved"], minion=True)
        minion = compact(raw.pop("minion", None) or {}, MINION_FIELDS) if raw.get("minion") else {}
        stats = compact(raw)
        regex = vendor_regex(stage_items) if gear_plan else ""
        xml = with_notes(lab.export_xml(), stage_notes(level, regex, motivo))
        filename = stage_filename(level, motivo)
        (folder / filename).write_text(xml, encoding="utf-8")
        (folder / filename.replace(".xml", ".codigo-pob.txt")).write_text(pob_code(xml), encoding="utf-8")
        current = set(nodes) | set(asc_nodes)
        return {"arquivo": filename, "level": level, "respec": motivo, "config": config, "atributos": atributos,
                "regex_vendedor": regex, "conjunto": conjunto, "gargalo": bottleneck_at(bottlenecks, level),
                "portao": bottleneck_at(gates, level),
                "pontos": {"disponiveis": budget, "usados": len(nodes), "cortados": max(0, len(planned) - len(nodes)),
                           "ascendencia": len(asc_nodes)},
                "gems": plan, "nos_novos": names(sorted(current - previous_nodes)),
                "nos_removidos": names(sorted(previous_nodes - current)) if motivo else [],
                "gear": stage_items, "stats": stats, "minion": minion, "antes": antes, "avisos": avisos, "_nodes": current}

    stages, previous = [], set()
    try:
        for level in levels:
            stage = build(level, None, previous, None)
            stages.append(stage)
            previous = stage["_nodes"]
            for r in (x for x in respecs if x["level"] == level):
                remove = set(r["remove"])
                ordem[:] = [n for n in ordem if n not in remove] + [n for n in r["add"] if n not in ordem]
                base_nodes[:] = [n for n in base_nodes if n not in remove]
                if r["skills"]:
                    groups = r["skills"]
                    gems_by_level = None  # o respec troca as skills: o plano por nível deixa de valer
                    selected = dict(r["select"] or {"group": 1, "part": None})
                elif r["select"]:
                    selected = dict(r["select"])
                if r["gear"]:
                    gear_plan.setdefault(level, []).extend(r["gear"])
                stage = build(level, r["motivo"], previous, stages[-1]["stats"])
                stages.append(stage)
                previous = stage["_nodes"]
    finally:
        lab.load_xml(base_xml, session["name"])
        session["selected_key"] = None
    for s in stages:
        s.pop("_nodes", None)
    md = render_md(session["name"], cls, session["ascendancy"], stages)
    (folder / "etapas.md").write_text(md, encoding="utf-8")
    # Um arquivo só com um loadout por etapa, para abrir e comparar dentro do PoB.
    titles = [(f"L{s['level']}" + (f" respec - {s['respec']}" if s.get("respec") else ""), (folder / s["arquivo"]).read_text(encoding="utf-8")) for s in stages]
    merged = merge_loadouts(titles, loadout_notes(session["name"], stages))
    (folder / f"{name}.loadouts.xml").write_text(merged, encoding="utf-8")
    (folder / f"{name}.loadouts.codigo-pob.txt").write_text(pob_code(merged), encoding="utf-8")
    return {"pasta": str(folder), "etapas_md": str(folder / "etapas.md"), "loadouts": str(folder / f"{name}.loadouts.xml"),
            "etapas": [{k: v for k, v in s.items() if k not in ("gear", "config")} for s in stages],
            "gear": [{"slot": g["slot"], "item": g["nome"]} for g in items], "aproximacoes": APROXIMACOES}
