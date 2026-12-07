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
     "resumo": "Fendas que abrem no mapa e soltam ondas de monstros; colmeias (Hive) com versão mais forte.",
     "entrada": "Mapa com Breach (aparece sozinho ou por tábua de Breach); Breachstone para o chefe.",
     "saidas": "Splinters e Breachstones, catalisadores, itens de Breach.", "exchange": ["Breach"],
     "alavancas": ["Subárvore Breach do atlas", "Tábua de Breach na torre", "Quantidade e raridade de monstros"],
     "contar": ["Splinters por mapa", "Colmeias abertas", "Catalisadores"],
     "verificar": "Nomes das saídas e do chefe da Breachstone [VERIFY]"},
    {"id": "expedition", "nome": "Expedition", "grupo": "liga", "icone": "Expedition", "subarvore": "Expedition",
     "resumo": "Explosivos detonam remanescentes e marcadores; monstros rúnicos e baús soltam artefatos.",
     "entrada": "Mapa com Expedition; logbooks para a área própria.",
     "saidas": "Artefatos (moeda dos vendedores), logbooks, Verisium.", "exchange": ["Expedition", "Verisium"],
     "alavancas": ["Subárvore Expedition", "Hilda: Terras Devastadas", "Jado: Conhecimento Oriental"],
     "contar": ["Artefatos por mapa", "Logbooks", "Remanescentes de Verisium"],
     "verificar": "Ligação Verisium -> Expedition pelo stat da passiva do Jado (expedition2_remnant) [VERIFY]"},
    {"id": "delirium", "nome": "Delirium", "grupo": "liga", "icone": "Delirium", "subarvore": "Delirium",
     "resumo": "Névoa que acompanha o jogador e aumenta dificuldade e recompensa enquanto ele avança.",
     "entrada": "Espelho de Delirium no mapa; Simulacrum para a arena.",
     "saidas": "Emoções destiladas, splinters de Simulacrum, recompensas da névoa.", "exchange": ["Delirium"],
     "alavancas": ["Subárvore Delirium", "Tábua de Delirium", "Velocidade de limpeza (a névoa recua)"],
     "contar": ["Splinters de Simulacrum por mapa", "Emoções destiladas", "Mapas com espelho"],
     "verificar": None},
    {"id": "ritual", "nome": "Ritual", "grupo": "liga", "icone": "Ritual", "subarvore": "Ritual",
     "resumo": "Altares com ondas de monstros revividos; o tributo compra recompensas no fim.",
     "entrada": "Mapa com Ritual (altares).",
     "saidas": "Omens e itens comprados com tributo.", "exchange": ["Ritual"],
     "alavancas": ["Subárvore Ritual", "Tábua de Ritual", "Rerolagem das recompensas com tributo"],
     "contar": ["Tributo por mapa", "Omens comprados", "Rerolagens"],
     "verificar": "Exchange 'Ritual' = omens no poe.ninja (conferido em 2026-12-06)"},
    {"id": "abyss", "nome": "Abyss", "grupo": "liga", "icone": "Abyss", "subarvore": "Abyss",
     "resumo": "Fendas abissais que seguem o jogador; versões Overrun e Abyssal Depths.",
     "entrada": "Mapa com Abyss; o conteúdo vira Overrun por mod ou passiva.",
     "saidas": "Itens e moedas abissais.", "exchange": ["Abyss"],
     "alavancas": ["Subárvore Abyss", "Abyss Overrun", "Abyssal Depths"],
     "contar": ["Fendas por mapa", "Depths encontrados", "Saídas abissais"],
     "verificar": "Saídas exatas no 1.0 [VERIFY]"},
    {"id": "incursion", "nome": "Incursion", "grupo": "liga", "icone": "Incursion", "subarvore": "Incursion",
     "resumo": "Subárvore nova no cliente (dados de 2026-12); mecânica a levantar quando saírem as notas.",
     "entrada": "[VERIFY]", "saidas": "[VERIFY]", "exchange": [],
     "alavancas": ["Subárvore Incursion"], "contar": ["A definir depois do primeiro teste"],
     "verificar": "Mecânica sem notas lidas: tudo pendente [VERIFY]"},
    # ---- conteúdo do mapa ----
    {"id": "essence", "nome": "Essências", "grupo": "mapa", "icone": "EssenceOverrun", "subarvore": None,
     "resumo": "Monstros presos em essência; libertar dá a essência.",
     "entrada": "Mapas com essências (passivas e tábuas aumentam).",
     "saidas": "Essências.", "exchange": ["Essences"],
     "alavancas": ["Nós de essência do atlas", "Doryani: Corrupção Arcaica"],
     "contar": ["Essências por mapa, por tipo"], "verificar": None},
    {"id": "strongbox", "nome": "Caixas-forte", "grupo": "mapa", "icone": "StrongboxMonsterousTreasure",
     "subarvore": None,
     "resumo": "Baús guardados que soltam ondas; as únicas têm saída própria.",
     "entrada": "Mapas com caixas-forte; chaves para o Relicário.",
     "saidas": "Moeda, itens, uniques, chaves.", "exchange": [],
     "alavancas": ["Jado: Buscadores do Tesouro, Relíquias Roubadas", "Doryani: Guardiões Mecânicos"],
     "contar": ["Caixas por mapa", "Caixas únicas", "Chaves"], "verificar": None},
    {"id": "shrine", "nome": "Santuários", "grupo": "mapa", "icone": None, "subarvore": None,
     "resumo": "Buffs temporários; ajudam a limpar mais rápido, sem saída própria.",
     "entrada": "Mapas com santuários.", "saidas": "Nenhuma direta: velocidade.", "exchange": [],
     "alavancas": ["Nós de santuário do atlas"], "contar": ["Mapas por hora com e sem"], "verificar": None},
    {"id": "rogue_exile", "nome": "Exilados Renegados", "grupo": "mapa", "icone": None, "subarvore": None,
     "resumo": "Inimigos com equipamento próprio; bons drops de item.",
     "entrada": "Mapas com exilados.", "saidas": "Itens raros e uniques.", "exchange": [],
     "alavancas": ["Hilda: Jogo Perigoso", "Nós de exilado do atlas"],
     "contar": ["Exilados mortos", "Itens vendáveis"], "verificar": None},
    {"id": "azmeri", "nome": "Espíritos Azmeri", "grupo": "mapa", "icone": "AzmeriSpiritGuide", "subarvore": None,
     "resumo": "Espíritos que possuem monstros e aumentam o que eles soltam.",
     "entrada": "Mapas com espíritos.", "saidas": "Drops dos monstros possuídos.", "exchange": [],
     "alavancas": ["Doryani: Barragem do Rio", "Hilda: Vontade dos Draíocht, Chamado dos Espíritos"],
     "contar": ["Monstros possuídos mortos", "Drops deles"], "verificar": "Efeito exato da possessão [VERIFY]"},
    {"id": "monstros", "nome": "Monstros raros e mágicos", "grupo": "mapa", "icone": None, "subarvore": None,
     "resumo": "Mais monstros e mais modificadores = mais drop genérico.",
     "entrada": "Qualquer mapa; waystone com modificadores.", "saidas": "Drop genérico (moeda, itens).",
     "exchange": [],
     "alavancas": ["Hilda: Época de Reprodução", "Doryani: Pressão Evolucionária, Aquisição Cuidadosa"],
     "contar": ["Moeda por mapa"], "verificar": None},
    {"id": "corrupcao", "nome": "Corrupção e irradiação", "grupo": "mapa", "icone": "Corrupted", "subarvore": None,
     "resumo": "Mapas corrompidos, irradiados ou purificados mudam nível e recompensa.",
     "entrada": "Waystones corrompidas; Corruption Nexus.", "saidas": "Mapas mais fortes, mods extras.",
     "exchange": [],
     "alavancas": ["Doryani: Seguranças Liberadas, Conexão Volátil", "Jado: Missões Inesperadas"],
     "contar": ["Mapas corrompidos rodados", "Waystones gastas e ganhas"], "verificar": None},
    # ---- chefes e progressão ----
    {"id": "chefe_mapa", "nome": "Chefes de mapa", "grupo": "chefes", "icone": "PowerfulMapBoss",
     "subarvore": None,
     "resumo": "Chefes poderosos e mortais no fim do mapa.",
     "entrada": "Waystone; mais chance de chefe poderoso por passiva.", "saidas": "Uniques, waystones.",
     "exchange": [],
     "alavancas": ["Hilda: Presa Poderosa, Caçada Paciente", "Jado: Nas Mãos Erradas"],
     "contar": ["Chefes poderosos mortos", "Uniques"], "verificar": None},
    {"id": "pinaculo", "nome": "Cidadelas e chefes supremos", "grupo": "chefes", "icone": "DeadlyMapBoss",
     "subarvore": None,
     "resumo": "Cidadelas no atlas levam aos fragmentos dos chefes supremos.",
     "entrada": "Achar a cidadela no atlas; fragmentos para o chefe supremo.",
     "saidas": "Fragmentos, lineage supports, uniques de chefe.", "exchange": ["Fragments", "LineageSupportGems"],
     "alavancas": ["Doryani: Cabeça da Cobra", "Jado: Histórias Omitidas", "Hilda: Eviscerar e Esfolar"],
     "contar": ["Tempo até achar a cidadela", "Fragmentos", "Lineage supports"], "verificar": None},
    {"id": "atlas", "nome": "Exploração do atlas", "grupo": "chefes", "icone": "UniqueMap", "subarvore": None,
     "resumo": "Revelar mapas, anomalias e biomas; sustenta waystones.",
     "entrada": "Waystones.", "saidas": "Acesso a mapas especiais e sustento de waystone.", "exchange": [],
     "alavancas": ["Doryani: Padrões Ocultos, Vestígios de Grandeza", "Jado: Ameaças Imprevistas"],
     "contar": ["Waystones no início e no fim", "Mapas especiais revelados"], "verificar": None},
    {"id": "tabuas", "nome": "Tábuas precursoras", "grupo": "chefes", "icone": None, "subarvore": None,
     "resumo": "Tábuas nas torres adicionam conteúdo aos mapas em volta.",
     "entrada": "Tábuas (drop de mapa).", "saidas": "Mais da mecânica da tábua; tábuas boas vendem.",
     "exchange": [],
     "alavancas": ["Hilda: Inscrições Antigas", "Jado: Traduções Parciais"],
     "contar": ["Tábuas gastas", "Mapas cobertos por tábua"],
     "verificar": "Tábuas não aparecem no exchange do poe.ninja (0 linhas em 2026-12-06): preço à mão"},
    {"id": "itens", "nome": "Itens excepcionais e uniques", "grupo": "chefes", "icone": None, "subarvore": None,
     "resumo": "Bases excepcionais e uniques de qualquer fonte.",
     "entrada": "Qualquer mapa.", "saidas": "Bases excepcionais, uniques.", "exchange": [],
     "alavancas": ["Jado: Avaliação Perspicaz"], "contar": ["Bases excepcionais", "Uniques vendidos"],
     "verificar": None},
    # ---- fora dos mapas ----
    {"id": "trial_chaos", "nome": "Trial of Chaos", "grupo": "fora", "icone": None, "subarvore": None,
     "resumo": "Rodadas com modificadores escolhidos; falhar perde o loot da run.",
     "entrada": "Inscribed Ultimatum.", "saidas": "Moeda, Soul Cores, recompensas de rodada.",
     "exchange": ["SoulCores", "Fragments"], "alavancas": ["Modificadores que a build aguenta"],
     "contar": ["Runs completas e falhas", "Rodada alcançada"], "verificar": None},
    {"id": "sekhemas", "nome": "Trial of the Sekhemas", "grupo": "fora", "icone": None, "subarvore": None,
     "resumo": "Salas com honra como vida; relíquias aumentam a recompensa.",
     "entrada": "Djinn Barya.", "saidas": "Relíquias, moeda.", "exchange": ["Fragments"],
     "alavancas": ["Relíquias equipadas"], "contar": ["Runs", "Andar final"],
     "verificar": "Saídas no 1.0 [VERIFY]"},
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
                    out[mech].append({"mestre": master["id"], "id": n["id"], "nome": n["nome_pt"],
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
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "estrategia"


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
