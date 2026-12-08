"""Catálogo de mecânicas de farm do PoE 2 e estratégias montadas pelo autor (2026-12-07).

Cada mecânica junta quatro coisas:

- **Do jogo** (`gamedata`): ícone do conteúdo no atlas, subárvore do atlas quando existe, e as passivas dos mestres
  (Doryani, Hilda, Jado) que mexem nela. O vínculo passiva -> mecânica é por palavra no id do stat e no texto em
  inglês (`PADROES`): é uma pista de busca, não prova de que a passiva rende.
- **Do mercado** (`detector`): os tipos do exchange do poe.ninja onde a saída da mecânica aparece e, das ligas no
  cache, as saídas mais caras do começo e o dia em que caíram à metade. Preço de saída, não lucro.
- **Escrito à mão** (`CATALOGO`): entrada, saídas, alavancas e o que contar numa sessão. O que não vem dos dados do
  jogo está marcado [VERIFY].
- **Estratégia** (`private/farm/estrategias.json`, do autor, fora do git): mecânicas + mestre e passivas escolhidas
  (uma por fileira) + subárvores + tábuas + build + estado. Sessões medidas (`sessoes.md`) entram pelo nome.

O levantamento antigo em `private/farm/estrategias.md` é lido só para listar nome e estado.
"""
from __future__ import annotations

import json
import re
import statistics
import time
import unicodedata
from pathlib import Path

from src import storage
from src.farm import detector, gamedata

PRIVATE = storage.ROOT / "private" / "farm"
STRATEGIES = PRIVATE / "estrategias.json"
SURVEY = PRIVATE / "estrategias.md"
STATES = ("ideia", "pendente de teste", "medida", "descartada", "invalidada")

# Contagem comum a toda sessão (método do Game Brain: lucro só de sessão medida).
MEDIR_BASE = [
    "Duração (cronômetro, do primeiro mapa ao último)",
    "Rodadas (mapas ou entradas)",
    "Custo de entrada: waystones, tábuas, fragmentos e consumíveis, pelo preço do dia",
    "Receita: o que vendeu ou vale no exchange no dia (fonte e data do preço)",
]

GRUPOS = {
    "liga": "Mecânicas com subárvore no atlas",
    "mapa": "Conteúdo dentro do mapa",
    "chefes": "Chefes e progressão do atlas",
    "fora": "Fora dos mapas",
    "mercado": "Trade e exchange (sem mapa)",
}

# Palavras no id do stat (ou no texto em inglês) que ligam uma passiva de mestre a uma mecânica.
PADROES = {
    "breach": r"breach",
    "expedition": r"expedition|runic|remnant|verisium",
    "delirium": r"delirium|simulacrum",
    "ritual": r"ritual|tribute|omen",
    "abyss": r"abyss",
    "incursion": r"incursion",
    "essence": r"essence",
    "strongbox": r"strongbox|rare_chest|reliquary|cryptic",
    "shrine": r"shrine",
    "rogue_exile": r"rogue_exile|rogue exile",
    "azmeri": r"azmeri",
    "monstros": r"rare_monster|magic_monster|monster_mod|rare monsters|magic monster",
    "corrupcao": r"corrupt|irradiat|sanctif|cleansed",
    "chefe_mapa": r"map_boss|powerful_boss|powerful_map_boss|map bosses",
    "pinaculo": r"pinnacle|citadel|lineage",
    "tabuas": r"tablet",
    "atlas": r"hidden_map|reveal|nearby maps|biome|waystone|terraformer",
    "itens": r"exceptional|unique_item|item_rarity|items_drop",
}

CATALOGO = [
    # ---- mecânicas com subárvore no atlas ----
    {"id": "breach", "nome": "Breach", "grupo": "liga", "icone": "Breach", "subarvore": "Breach",
     "resumo": "Fendas que abrem no mapa e soltam ondas de monstros; Hives com versão mais forte.",
     "entrada": "Mapa com Breach (aparece sozinho ou por Breach Tablet); Breachstone para o chefe.",
     "saidas": "Splinters e Breachstones, Catalysts, itens de Breach.", "exchange": ["Breach"],
     "alavancas": ["Subárvore Breach do atlas", "Breach Tablet na torre", "Quantidade e raridade de monstros"],
     "contar": ["Splinters por mapa", "Hives abertas", "Catalysts"],
     "verificar": "Nomes das saídas e do chefe da Breachstone [VERIFY]"},
    {"id": "expedition", "nome": "Expedition", "grupo": "liga", "icone": "Expedition", "subarvore": "Expedition",
     "resumo": "Explosives detonam Remnants e Markers; Runic Monsters e baús soltam Artifacts.",
     "entrada": "Mapa com Expedition; Logbooks para a área própria.",
     "saidas": "Artifacts (moeda dos vendedores), Logbooks, Verisium.", "exchange": ["Expedition", "Verisium"],
     "alavancas": ["Subárvore Expedition", "Hilda: Scarred Lands", "Jado: Eastern Knowledge"],
     "contar": ["Artifacts por mapa", "Logbooks", "Verisium Remnants"],
     "verificar": "Ligação Verisium -> Expedition pelo stat da passiva do Jado (expedition2_remnant) [VERIFY]"},
    {"id": "delirium", "nome": "Delirium", "grupo": "liga", "icone": "Delirium", "subarvore": "Delirium",
     "resumo": "Fog que acompanha o jogador e aumenta dificuldade e recompensa enquanto ele avança.",
     "entrada": "Mirror of Delirium no mapa; Simulacrum para a arena.",
     "saidas": "Distilled Emotions, Simulacrum Splinters, recompensas da Fog.", "exchange": ["Delirium"],
     "alavancas": ["Subárvore Delirium", "Delirium Tablet", "Velocidade de limpeza (a Fog recua)"],
     "contar": ["Simulacrum Splinters por mapa", "Distilled Emotions", "Mapas com espelho"],
     "verificar": None},
    {"id": "ritual", "nome": "Ritual", "grupo": "liga", "icone": "Ritual", "subarvore": "Ritual",
     "resumo": "Ritual Altars com ondas de monstros revividos; o Tribute compra recompensas no fim.",
     "entrada": "Mapa com Ritual Altars.",
     "saidas": "Omens e itens comprados com Tribute.", "exchange": ["Ritual"],
     "alavancas": ["Subárvore Ritual", "Ritual Tablet", "Reroll das recompensas com Tribute"],
     "contar": ["Tribute por mapa", "Omens comprados", "Rerolls"],
     "verificar": "Exchange 'Ritual' = omens no poe.ninja (conferido em 2026-12-06)"},
    {"id": "abyss", "nome": "Abyss", "grupo": "liga", "icone": "Abyss", "subarvore": "Abyss",
     "resumo": "Abyss Pits/Cracks que seguem o jogador; versões Overrun e Abyssal Depths.",
     "entrada": "Mapa com Abyss; o conteúdo vira Overrun por mod ou passiva.",
     "saidas": "Itens e moedas de Abyss.", "exchange": ["Abyss"],
     "alavancas": ["Subárvore Abyss", "Abyss Overrun", "Abyssal Depths"],
     "contar": ["Abyss por mapa", "Abyssal Depths encontrados", "Saídas de Abyss"],
     "verificar": "Saídas exatas no 1.0 [VERIFY]"},
    {"id": "incursion", "nome": "Incursion", "grupo": "liga", "icone": "Incursion", "subarvore": "Incursion",
     "resumo": "Subárvore nova no cliente (dados de 2026-12); mecânica a levantar quando saírem as notas.",
     "entrada": "[VERIFY]", "saidas": "[VERIFY]", "exchange": [],
     "alavancas": ["Subárvore Incursion"], "contar": ["A definir depois do primeiro teste"],
     "verificar": "Mecânica sem notas lidas: tudo pendente [VERIFY]"},
    # ---- conteúdo do mapa ----
    {"id": "essence", "nome": "Essences", "grupo": "mapa", "icone": "EssenceOverrun", "subarvore": None,
     "resumo": "Monstros presos em Essence; libertar dá a Essence.",
     "entrada": "Mapas com Essences (passivas e Tablets aumentam).",
     "saidas": "Essences.", "exchange": ["Essences"],
     "alavancas": ["Nós de Essence do atlas", "Doryani: Archaic Corruption"],
     "contar": ["Essences por mapa, por tipo"], "verificar": None},
    {"id": "strongbox", "nome": "Strongboxes", "grupo": "mapa", "icone": "StrongboxMonsterousTreasure",
     "subarvore": None,
     "resumo": "Strongboxes guardados que soltam ondas; os Unique têm saída própria.",
     "entrada": "Mapas com Strongboxes; keys para o Twilight Reliquary.",
     "saidas": "Moeda, itens, uniques, keys.", "exchange": [],
     "alavancas": ["Jado: Trove Seekers, Stolen Relics", "Doryani: Mechanical Guardians"],
     "contar": ["Strongboxes por mapa", "Unique Strongboxes", "Keys"], "verificar": None},
    {"id": "shrine", "nome": "Shrines", "grupo": "mapa", "icone": None, "subarvore": None,
     "resumo": "Shrine buffs temporários; ajudam a limpar mais rápido, sem saída própria.",
     "entrada": "Mapas com Shrines.", "saidas": "Nenhuma direta: velocidade.", "exchange": [],
     "alavancas": ["Nós de Shrine do atlas"], "contar": ["Mapas por hora com e sem"], "verificar": None},
    {"id": "rogue_exile", "nome": "Rogue Exiles", "grupo": "mapa", "icone": None, "subarvore": None,
     "resumo": "Inimigos com equipamento próprio; bons drops de item.",
     "entrada": "Mapas com Rogue Exiles.", "saidas": "Itens raros e uniques.", "exchange": [],
     "alavancas": ["Hilda: Dangerous Game", "Nós de Rogue Exile do atlas"],
     "contar": ["Rogue Exiles mortos", "Itens vendáveis"], "verificar": None},
    {"id": "azmeri", "nome": "Azmeri Spirits", "grupo": "mapa", "icone": "AzmeriSpiritGuide", "subarvore": None,
     "resumo": "Azmeri Spirits que possuem (Possess) monstros e aumentam o que eles soltam.",
     "entrada": "Mapas com Azmeri Spirits.", "saidas": "Drops dos monstros Possessed.", "exchange": [],
     "alavancas": ["Doryani: Dam the River", "Hilda: Vontade dos Draíocht, Call of the Spirits"],
     "contar": ["Monstros Possessed mortos", "Drops deles"], "verificar": "Efeito exato da possessão [VERIFY]"},
    {"id": "monstros", "nome": "Rare and Magic Monsters", "grupo": "mapa", "icone": None, "subarvore": None,
     "resumo": "Mais monstros e mais Monster Modifiers = mais drop genérico.",
     "entrada": "Qualquer mapa; Waystone com modifiers.", "saidas": "Drop genérico (moeda, itens).",
     "exchange": [],
     "alavancas": ["Hilda: Breeding Season", "Doryani: Evolutionary Pressure, Careful Procurement"],
     "contar": ["Moeda por mapa"], "verificar": None},
    {"id": "corrupcao", "nome": "Corruption and Irradiation", "grupo": "mapa", "icone": "Corrupted", "subarvore": None,
     "resumo": "Mapas Corrupted, Irradiated ou Cleansed mudam nível e recompensa.",
     "entrada": "Corrupted Waystones; Corruption Nexus.", "saidas": "Mapas mais fortes, modifiers extras.",
     "exchange": [],
     "alavancas": ["Doryani: Disengaged Safeties, Volatile Connection", "Jado: Unexpected Missions"],
     "contar": ["Mapas Corrupted rodados", "Waystones gastas e ganhas"], "verificar": None},
    # ---- chefes e progressão ----
    {"id": "chefe_mapa", "nome": "Map Bosses", "grupo": "chefes", "icone": "PowerfulMapBoss",
     "subarvore": None,
     "resumo": "Powerful e Deadly Map Bosses no fim do mapa.",
     "entrada": "Waystone; mais chance de Powerful Map Boss por passiva.", "saidas": "Uniques, waystones.",
     "exchange": [],
     "alavancas": ["Hilda: Mighty Prey, Patient Battue", "Jado: In The Wrong Hands"],
     "contar": ["Powerful Map Bosses mortos", "Uniques"], "verificar": None},
    {"id": "pinaculo", "nome": "Citadels and Pinnacle Bosses", "grupo": "chefes", "icone": "DeadlyMapBoss",
     "subarvore": None,
     "resumo": "Citadels no atlas levam aos Fragments dos Pinnacle Bosses.",
     "entrada": "Achar a Citadel no atlas; Fragments para o Pinnacle Boss.",
     "saidas": "Fragments, Lineage Supports, uniques de chefe.", "exchange": ["Fragments", "LineageSupportGems"],
     "alavancas": ["Doryani: Head of the Snake", "Jado: Untold Histories", "Hilda: Gutting and Skinning"],
     "contar": ["Tempo até achar a Citadel", "Fragments", "Lineage Supports"], "verificar": None},
    {"id": "atlas", "nome": "Atlas Exploration", "grupo": "chefes", "icone": "UniqueMap", "subarvore": None,
     "resumo": "Revelar mapas, Anomaly Maps e biomes; sustenta Waystones.",
     "entrada": "Waystones.", "saidas": "Acesso a mapas especiais e sustento de Waystone.", "exchange": [],
     "alavancas": ["Doryani: Hidden Patterns, Remnants of Greatness", "Jado: Unforeseen Threats"],
     "contar": ["Waystones no início e no fim", "Mapas especiais revelados"], "verificar": None},
    {"id": "tabuas", "nome": "Precursor Tablets", "grupo": "chefes", "icone": None, "subarvore": None,
     "resumo": "Precursor Tablets nas Towers adicionam conteúdo aos mapas em volta.",
     "entrada": "Tablets (drop de mapa).", "saidas": "Mais da mecânica da Tablet; Tablets boas vendem.",
     "exchange": [],
     "alavancas": ["Hilda: Ancient Inscriptions", "Jado: Partial Translations"],
     "contar": ["Tablets gastas", "Mapas cobertos por Tablet"],
     "verificar": "Tablets não aparecem no exchange do poe.ninja (0 linhas em 2026-12-06): preço à mão"},
    {"id": "itens", "nome": "Exceptional Items and Uniques", "grupo": "chefes", "icone": None, "subarvore": None,
     "resumo": "Exceptional Items e uniques de qualquer fonte.",
     "entrada": "Qualquer mapa.", "saidas": "Exceptional Items, uniques.", "exchange": [],
     "alavancas": ["Jado: Keen Appraisal"], "contar": ["Exceptional Items", "Uniques vendidos"],
     "verificar": None},
    # ---- fora dos mapas ----
    {"id": "trial_chaos", "nome": "Trial of Chaos", "grupo": "fora", "icone": None, "subarvore": None,
     "resumo": "Trials com modifiers escolhidos; falhar perde o loot da run.",
     "entrada": "Inscribed Ultimatum.", "saidas": "Moeda, Soul Cores, recompensas de rodada.",
     "exchange": ["SoulCores", "Fragments"], "alavancas": ["Modifiers que a build aguenta"],
     "contar": ["Runs completas e falhas", "Rodada alcançada"], "verificar": None},
    {"id": "sekhemas", "nome": "Trial of the Sekhemas", "grupo": "fora", "icone": None, "subarvore": None,
     "resumo": "Salas com Honour como vida; Relics aumentam a recompensa.",
     "entrada": "Djinn Barya.", "saidas": "Relics, moeda.", "exchange": ["Fragments"],
     "alavancas": ["Relics equipadas"], "contar": ["Runs", "Andar final"],
     "verificar": "Saídas no 1.0 [VERIFY]"},
    # ---- trade e exchange: lucro sem rodar conteúdo; precisa de gold para as taxas ----
    {"id": "exchange_flip", "nome": "Currency Exchange: spreads e três vias", "grupo": "mercado", "icone": None,
     "subarvore": None,
     "resumo": "Ordens no exchange abaixo e acima do preço do meio; volta por três moedas (ex.: Alch -> Regal -> Ex) "
               "em vez de duas. Maior nos dias 1-2, quando ninguém sabe o preço.",
     "entrada": "Exchange liberado no Ato 4; gold para as taxas; antes disso, pares de moeda numa stash pública.",
     "saidas": "Exalted e Divine.", "exchange": [],
     "alavancas": ["Gold acumulado para taxa (vender raros ao vendedor)", "As 10 vagas de ordem ocupadas",
                   "Horário: comprar quando US/EU dormem, vender quando acordam [VERIFY]"],
     "contar": ["Gold gasto em taxa", "Ordens fechadas", "Ex/div no começo e no fim (mesma cotação)"],
     "verificar": "Spread das primeiras horas não aparece no histórico diário do poe.ninja"},
    {"id": "investimento", "nome": "Investimento: comprar e segurar", "grupo": "mercado", "icone": None,
     "subarvore": None,
     "resumo": "Comprar nos primeiros dias o que o histórico mostra subindo na liga (Chaos Orb, omens de craft, "
               "Perfect Chaos, Hinekora's Lock) e vender semanas depois. Exalted perde valor contra Divine o tempo todo.",
     "entrada": "Divines ou Exalted livres na semana 1.", "saidas": "Divine.",
     "exchange": ["Currency", "Ritual", "Abyss", "Fragments"],
     "alavancas": ["Dia da compra", "Dia da venda", "Comparar com a mesma semana da liga anterior (aba Preços)"],
     "contar": ["Preço de compra e de venda com data", "Quantidade", "Ganho em divine contra só guardar divine"],
     "verificar": "Calendário de duas ligas 0.5 só; patch muda demanda (ex.: sockets de joia na árvore da 1.0)"},
    {"id": "live_search", "nome": "Live search: uniques e joias abaixo do preço", "grupo": "mercado", "icone": None,
     "subarvore": None,
     "resumo": "Busca ao vivo no trade com preço máximo: uniques de leveling no dia 1, joias e uniques de endgame "
               "(Prism of Belief, Megalomaniac, Timeless) na semana 1-2. Comprar o que aparece barato e revender.",
     "entrada": "Capital e um filtro de uma build que você conhece bem.", "saidas": "Divine; itens que você usa.",
     "exchange": [],
     "alavancas": ["Filtro de uma build conhecida (notáveis ofensivos difíceis de alcançar)",
                   "Só comprar item que você usaria se não vender"],
     "contar": ["Compras", "Vendas e preço", "Itens parados ou vendidos com perda"],
     "verificar": "Nomes de itens e preços são da 0.5 [VERIFY na 1.0]"},
    {"id": "craft_venda", "nome": "Craft para vender: gems e nichos", "grupo": "mercado", "icone": None,
     "subarvore": None,
     "resumo": "Gems de skill meta com 20% e 5 sockets corrompidas atrás de +1 ou 23%; supports exatas cortadas das "
               "Uncut; uniques com anoint ou socket novo da temporada. Satura quando fica público.",
     "entrada": "Uncut Skill/Support Gems, Gemcutter's Prism, Perfect Jeweller's Orb, Vaal Orb.",
     "saidas": "Gems prontas, itens craftados.", "exchange": ["UncutGems"],
     "alavancas": ["Gem da skill mais usada da liga (poe.ninja)", "Custo por tentativa contra o preço de cada resultado"],
     "contar": ["Tentativas", "Resultados (+1, 23%, ruim revendível, perdido)", "Custo e receita"],
     "verificar": "Chance de +1 na Vaal e regras de corrupção na 1.0 [VERIFY]"},
]


# Nomes em inglês dos guias que apontam para cada mecânica (para ligar o levantamento antigo).
APELIDOS = {
    "breach": ["breach", "hive"], "expedition": ["expedition"], "delirium": ["delirium", "simulacrum"],
    "ritual": ["ritual"], "abyss": ["abyss"], "essence": ["essence"], "strongbox": ["strongbox"],
    "pinaculo": ["citadel", "pinnacle"], "tabuas": ["tablet"], "trial_chaos": ["trial of chaos"],
    "sekhemas": ["sekhema"], "chefe_mapa": ["map boss"], "rogue_exile": ["rogue exile"],
}


def _history(league: str) -> dict | None:
    f = detector._cache_path(league)
    if not f.is_file():
        return None
    try:
        data = detector._decode(json.loads(f.read_text(encoding="utf-8")))
    except Exception:
        return None
    return data if data.get("items") else None


def precos(types: list[str], leagues: list[str] | None = None, top: int = 5) -> list[dict]:
    """Por liga no cache: as saídas mais caras do começo nos tipos dados, com o dia em que caíram à metade."""
    out = []
    for league in leagues or detector.leagues_cached():
        data = _history(league)
        if not data:
            continue
        rows = []
        for name, it in data["items"].items():
            if it["type"] not in types:
                continue
            w = detector.item_window(it["div"])
            if w and w["pico_div"] >= detector.MIN_PEAK_DIV:
                rows.append({"item": name, "tipo": it["type"], **w})
        rows.sort(key=lambda r: -r["pico_div"])
        halves = [r["dia_metade"] for r in rows if r["dia_metade"] is not None]
        out.append({"liga": league, "itens": len(rows), "top": rows[:top],
                    "dia_metade_mediana": round(statistics.median(halves), 1) if halves else None})
    return out


def ligar_mestres(atlas: dict) -> dict[str, list[dict]]:
    """Mecânica -> passivas de mestre que a citam (id do stat ou texto em inglês)."""
    out: dict[str, list[dict]] = {m: [] for m in PADROES}
    for master in atlas.get("mestres", []):
        for n in master["passivas"]:
            hay = " ".join(list(n["stats"]) + n["texto"]).lower()
            for mech, pat in PADROES.items():
                if re.search(pat, hay):
                    out[mech].append({"mestre": master["id"], "id": n["id"], "nome": n["nome"],
                                      "fileira": n["fileira"]})
    return out


def catalogo(com_precos: bool = True) -> dict:
    atlas = gamedata.atlas()
    links = ligar_mestres(atlas)
    icons = atlas.get("icones_conteudo", {})
    subs = {s["id"]: s for s in atlas.get("subarvores", [])}
    arte = atlas.get("arte", {})
    mechs = []
    for m in CATALOGO:
        row = dict(m)
        sub = subs.get(m["subarvore"] or "")
        icon = (sub or {}).get("icone") or icons.get(m["icone"] or "")
        row["icone_arte"] = arte.get(icon) if icon else None
        row["fundo_arte"] = arte.get(sub["fundo"]) if sub else None
        row["mestres"] = links.get(m["id"], [])
        row["medir"] = MEDIR_BASE + m["contar"]
        if com_precos and m["exchange"]:
            row["precos"] = precos(m["exchange"])
        mechs.append(row)
    masters = []
    for ms in atlas.get("mestres", []):
        mm = {k: v for k, v in ms.items() if k != "passivas"}
        mm["retrato_arte"] = arte.get(ms["retrato"])
        mm["passivas"] = []
        for n in ms["passivas"]:
            nn = dict(n)
            nn["icone_arte"] = arte.get(n["icone"])
            nn["icone_ativo_arte"] = arte.get(n["icone_ativo"])
            nn["mecanicas"] = [k for k, v in links.items() if any(x["id"] == n["id"] for x in v)]
            mm["passivas"].append(nn)
        masters.append(mm)
    return {"grupos": GRUPOS, "mecanicas": mechs, "mestres": masters, "regra_mestres": atlas.get("regra_mestres"),
            "versao_jogo": atlas.get("versao_jogo"), "estados": list(STATES), "medir_base": MEDIR_BASE}


# ---------- estratégias do autor ----------

def _load() -> list[dict]:
    if not STRATEGIES.is_file():
        return []
    return json.loads(STRATEGIES.read_text(encoding="utf-8")).get("estrategias", [])


def _save(rows: list[dict]):
    PRIVATE.mkdir(parents=True, exist_ok=True)
    STRATEGIES.write_text(json.dumps({"estrategias": rows}, ensure_ascii=False, indent=1), encoding="utf-8")


def _slug(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()  # "pública" -> "publica"
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-") or "estrategia"


def validar(st: dict, atlas: dict | None = None) -> list[str]:
    """Erros da estratégia: nome, mecânica conhecida, estado, e passivas do mestre (uma por fileira, até 4)."""
    errs = []
    if not str(st.get("nome") or "").strip():
        errs.append("falta o nome")
    known = {m["id"] for m in CATALOGO}
    bad = [m for m in st.get("mecanicas", []) if m not in known]
    if bad:
        errs.append(f"mecânica desconhecida: {', '.join(bad)}")
    if not st.get("mecanicas"):
        errs.append("escolha pelo menos uma mecânica")
    if st.get("estado", "ideia") not in STATES:
        errs.append(f"estado inválido: {st.get('estado')}")
    picks = st.get("passivas") or []
    if picks:
        atlas = atlas or gamedata.atlas()
        master = next((m for m in atlas["mestres"] if m["id"] == st.get("mestre")), None)
        if not master:
            errs.append("passivas sem mestre")
        else:
            by_id = {n["id"]: n for n in master["passivas"]}
            unknown = [p for p in picks if p not in by_id]
            if unknown:
                errs.append(f"passiva fora do mestre {master['id']}: {', '.join(unknown)}")
            rows = [by_id[p]["fileira"] for p in picks if p in by_id]
            rule = atlas.get("regra_mestres") or gamedata.MASTER_RULE
            if len(picks) > rule["pontos"]:
                errs.append(f"mais de {rule['pontos']} passivas")
            if rule.get("uma_por_fileira") and len(rows) != len(set(rows)):
                errs.append("duas passivas na mesma fileira")
    return errs


def salvar(st: dict) -> dict:
    st = {k: v for k, v in st.items() if v not in (None, "")}
    st.setdefault("estado", "ideia")
    errs = validar(st)
    if errs:
        raise ValueError("; ".join(errs))
    rows = _load()
    st["id"] = st.get("id") or _slug(st["nome"])
    now = time.strftime("%Y-%m-%d")
    old = next((r for r in rows if r["id"] == st["id"]), None)
    st["criada"] = (old or {}).get("criada") or now
    st["atualizada"] = now
    rows = [r for r in rows if r["id"] != st["id"]] + [st]
    _save(rows)
    return st


def apagar(sid: str) -> bool:
    rows = _load()
    keep = [r for r in rows if r["id"] != sid]
    if len(keep) == len(rows):
        return False
    _save(keep)
    return True


def levantamento() -> list[dict]:
    """Nome e estado das estratégias do levantamento antigo (`estrategias.md`), sem copiar o texto."""
    if not SURVEY.is_file():
        return []
    out = []
    cur = None
    for line in SURVEY.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^## (.+)$", line)
        if m:
            name = m.group(1).strip()
            cur = None if name.startswith("<") or name.lower().startswith("levantamento") else {"nome": name}
            if cur:
                out.append(cur)
            continue
        e = re.match(r"^- Estado:\s*(.+)$", line)
        if cur is not None and e and "estado" not in cur:
            cur["estado"] = e.group(1).strip()
    for r in out:
        low = r["nome"].lower()
        r["mecanicas"] = [m["id"] for m in CATALOGO
                          if any(a in low for a in APELIDOS.get(m["id"], [m["nome"].lower()]))]
    return out


def _resumo(ss: list[dict]) -> dict:
    """Sessões e mediana de lucro/h por moeda (div, ex e chaos não se misturam)."""
    by: dict[str, list[float]] = {}
    for s in ss:
        m = re.match(r"(-?[\d.]+)\s*(\w+)/h", s.get("Lucro/h", ""))
        if m:
            by.setdefault(m.group(2), []).append(float(m.group(1)))
    return {"sessoes": len(ss), "sessoes_lista": ss[-10:],
            "lucro_h": {u: round(statistics.median(v), 2) for u, v in by.items()}}


def estrategias(sessions: list[dict] | None = None) -> dict:
    """Estratégias do autor e do levantamento, cada uma com as sessões medidas (pelo nome)."""
    from src.farm import service
    if sessions is None:
        sessions = service._rows(service.SESSIONS.read_text(encoding="utf-8")) if service.SESSIONS.exists() else []
    by_name: dict[str, list] = {}
    for s in sessions:
        by_name.setdefault(str(s.get("Estratégia", "")).strip().lower(), []).append(s)
    rows = []
    for st in _load():
        ss = by_name.get(st["nome"].strip().lower(), [])
        rows.append({**st, "origem": "montada", **_resumo(ss)})
    for st in levantamento():
        ss = by_name.get(st["nome"].strip().lower(), [])
        rows.append({**st, "origem": "levantamento", **_resumo(ss)})
    return {"estrategias": rows, "arquivo": str(STRATEGIES), "levantamento": str(SURVEY)}
