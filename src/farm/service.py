"""Entrada HTTP/MCP do farm (`POST /api/farm/<ação>`, tool MCP `farm`).

Porte do PoE 1 (2026-12-06), sem a parte de atlas (o PoE 2 não tem export da árvore do atlas). Embrulha o detector
(`detector.py`) com respostas curtas e acrescenta o registro de sessões medidas em `private/farm/sessoes.md`
(método: `C:/GameBrain/metodo/farm.md`). Preço de saída não é lucro por hora: o lucro só vem de uma sessão medida, e é
a única coisa que `sessao` calcula.
"""
from __future__ import annotations

import re
import statistics
import threading
from datetime import date
from pathlib import Path

from src.farm import detector

_lock = threading.RLock()
PROJECT = Path(__file__).resolve().parents[2]
SESSIONS = PROJECT / "private" / "farm" / "sessoes.md"
LIMIT_MAX = 60
UNITS = ("div", "ex", "chaos")
HEADER = ("| Data | Liga | Estratégia | Build | Duração | Rodadas | Custo | Receita | Lucro/h "
          "| Preços (fonte, data) | Notas |")
SEP = "|---|---|---|---|---|---|---|---|---|---|---|"
NOTE = ("Preço de saída do exchange do poe.ninja, em divine; não é lucro por hora: lucro só de sessão medida "
        "(ação sessao). Sem a taxa do exchange.")


def _limit(p: dict, default: int = 15) -> int:
    try:
        n = int(p.get("limite") or default)
    except (TypeError, ValueError):
        n = default
    return max(1, min(LIMIT_MAX, n))


def _league(p: dict, required: bool = True) -> str:
    league = str(p.get("liga") or "").strip()
    if not league and required:
        raise ValueError("liga obrigatória (nome do poe.ninja, ex.: Forbidden Rites; ação ligas lista as que existem).")
    return league


def _leagues(p: dict) -> list[str]:
    raw = p.get("ligas") or []
    if isinstance(raw, str):
        raw = re.split(r"[,;]", raw)
    out = [str(x).strip() for x in raw if str(x).strip()]
    if not out:
        out = detector.leagues()
    if not out:
        raise ValueError("ligas obrigatório: lista de ligas passadas (ex.: [\"Runes of Aldur\", \"Forbidden Rites\"]).")
    return out


def a_ligas(p: dict) -> dict:
    return {"ligas": detector.leagues(),
            "nota": "O poe.ninja só guarda as ligas da versão atual; o primeiro uso de cada liga baixa o histórico "
                    "(um pedido por item, alguns minutos) e guarda em data/cache/farm/history/."}


def a_historico(p: dict) -> dict:
    league = _league(p)
    data = detector.history(league, refresh=bool(p.get("refazer")))
    return {"liga": league, "inicio": data["start"], "itens": len(data["items"])}


def a_janelas(p: dict) -> dict:
    out = detector.windows(detector.history(_league(p)))
    out["total"] = len(out["itens"])
    out["itens"] = out["itens"][:_limit(p)]
    out["por_tipo"] = dict(list(out["por_tipo"].items())[:10])
    out["nota"] = NOTE
    return out


def a_recorrentes(p: dict) -> dict:
    leagues = _leagues(p)
    rows = detector.recurring(leagues, min_leagues=int(p.get("min") or 2))
    return {"ligas": leagues, "total": len(rows), "itens": rows[:_limit(p)], "nota": NOTE}


def a_valorizacao(p: dict) -> dict:
    league = _league(p)
    rows = detector.appreciation(detector.history(league))
    return {"liga": league, "total": len(rows), "itens": rows[:_limit(p)],
            "nota": "x_div > 1 = rendeu mais que guardar divine. " + NOTE}


def a_altas(p: dict) -> dict:
    league = _league(p)
    rows = sorted(detector.spikes(detector.history(league)), key=lambda r: -r["maior_alta"])
    return {"liga": league, "total": len(rows), "itens": rows[:_limit(p)],
            "nota": "Alta de insumo data quando a estratégia se espalhou (vem dias depois do guia). " + NOTE}


def a_compras(p: dict) -> dict:
    leagues = _leagues(p)
    rows = detector.recurring_buys(leagues, min_leagues=int(p.get("min") or 2))
    return {"ligas": leagues, "total": len(rows), "itens": rows[:_limit(p)], "nota": NOTE}


def a_retrato(p: dict) -> dict:
    league = _league(p, required=False) or detector.current_league()
    path = detector.snapshot(league)
    return {"liga": league, "arquivo": str(path), "retratos": len(detector.load_snapshots(league))}


def a_sinais(p: dict) -> dict:
    league = _league(p, required=False) or detector.current_league()
    start = str(p.get("inicio") or "").strip()
    if not start:
        raise ValueError("inicio obrigatório: data de início da liga (AAAA-MM-DD).")
    date.fromisoformat(start)
    base_leagues = p.get("base") or []
    if isinstance(base_leagues, str):
        base_leagues = [x.strip() for x in base_leagues.split(",") if x.strip()]
    base = detector.baseline(base_leagues) if base_leagues else None
    out = detector.signals(league, start, base=base, limit=_limit(p, 20))
    out["base"] = base_leagues
    return out


def a_ranking_saidas(p: dict) -> dict:
    leagues = _leagues(p)
    rows = detector.output_ranking(leagues)
    return {"ligas": leagues, "total": len(rows), "itens": rows[:_limit(p, 30)],
            "ordem": "ligas com algum sinal, depois número de sinais, depois pico mediano em divine",
            "nota": ("Sinais: janela = caro nos dias 0-6 e caiu; valorizou = comprar nos dias 1-2 e vender no dia 14 deu "
                     ">= 1,3× em divine; alta = alta brusca de preço a partir do dia 3. " + NOTE)}


# ---------- sessões medidas ----------

def _num(p: dict, key: str, required: bool = True) -> float | None:
    v = p.get(key)
    if v in (None, ""):
        if required:
            raise ValueError(f"{key} obrigatório.")
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        raise ValueError(f"{key} precisa ser número, recebi {v!r}.")


def _cell(v) -> str:
    return str(v if v is not None else "").replace("|", "/").replace("\n", " ").strip()


def _fmt(x: float) -> str:
    return f"{x:.2f}".rstrip("0").rstrip(".") if x != int(x) else str(int(x))


def session_row(p: dict) -> tuple[str, dict]:
    """Linha da tabela de sessões e o resumo. Lucro/h = (receita − custo) / horas, na moeda dada."""
    for key in ("liga", "estrategia", "build"):
        if not str(p.get(key) or "").strip():
            raise ValueError(f"{key} obrigatório.")
    minutes = _num(p, "duracao_min")
    if minutes <= 0:
        raise ValueError("duracao_min precisa ser maior que zero.")
    cost, revenue = _num(p, "custo"), _num(p, "receita")
    unit = str(p.get("moeda") or "div").strip().lower()
    if unit not in UNITS:
        raise ValueError("moeda: div, ex ou chaos.")
    prices = str(p.get("precos") or "").strip()
    if not prices:
        raise ValueError("precos obrigatório: fonte e data dos preços (ex.: poe.ninja 2026-12-14).")
    day = str(p.get("data") or date.today().isoformat())
    date.fromisoformat(day)
    per_hour = (revenue - cost) * 60.0 / minutes
    rounds = p.get("rodadas")
    cells = [day, p["liga"], p["estrategia"], p["build"], f"{_fmt(minutes)} min",
             "" if rounds in (None, "") else rounds,
             f"{_fmt(cost)} {unit}", f"{_fmt(revenue)} {unit}", f"{per_hour:.2f} {unit}/h", prices,
             str(p.get("notas") or "").strip()]
    row = "| " + " | ".join(_cell(c) for c in cells) + " |"
    return row, {"data": day, "lucro": round(revenue - cost, 3), "lucro_h": round(per_hour, 3), "moeda": unit}


def a_sessao(p: dict) -> dict:
    row, summary = session_row(p)
    SESSIONS.parent.mkdir(parents=True, exist_ok=True)
    text = SESSIONS.read_text(encoding="utf-8") if SESSIONS.exists() else (
        "# Sessões de farm (PoE 2)\n\n" + HEADER + "\n" + SEP + "\n")
    if not text.endswith("\n"):
        text += "\n"
    SESSIONS.write_text(text + row + "\n", encoding="utf-8")
    same = [r for r in _rows(text + row) if r.get("Estratégia") == p["estrategia"]]
    return {**summary, "linha": row, "arquivo": str(SESSIONS), "sessoes_da_estrategia": len(same),
            "nota": "Uma sessão é amostra: repetir antes de comparar estratégias. Item sem comprador fica fora da receita."}


def _rows(text: str) -> list[dict]:
    lines = [l for l in text.splitlines() if l.startswith("|")]
    if len(lines) < 2:
        return []
    head = [c.strip() for c in lines[0].strip("|").split("|")]
    out = []
    for l in lines[2:]:
        cells = [c.strip() for c in l.strip("|").split("|")]
        if len(cells) == len(head):
            out.append(dict(zip(head, cells)))
    return out


def a_sessoes(p: dict) -> dict:
    rows = _rows(SESSIONS.read_text(encoding="utf-8")) if SESSIONS.exists() else []
    strat = str(p.get("estrategia") or "").strip().lower()
    if strat:
        rows = [r for r in rows if strat in r.get("Estratégia", "").lower()]
    by: dict[str, list[float]] = {}
    for r in rows:
        m = re.match(r"(-?[\d.]+)\s*(\w+)/h", r.get("Lucro/h", ""))
        if m:
            by.setdefault(f"{r.get('Estratégia')} ({m.group(2)})", []).append(float(m.group(1)))
    resumo = {k: {"sessoes": len(v), "lucro_h_mediana": round(statistics.median(v), 2)} for k, v in by.items()}
    return {"total": len(rows), "por_estrategia": resumo, "ranking": _session_ranking(by),
            "sessoes": rows[-_limit(p, 20):]}


def _session_ranking(by: dict[str, list[float]]) -> list[dict]:
    """Estratégias pela mediana de lucro/h, separadas por moeda (div, ex e chaos não se comparam sem cotação)."""
    rows = []
    for key, vals in by.items():
        m = re.match(r"(.*) \((\w+)\)$", key)
        name, unit = (m.group(1), m.group(2)) if m else (key, "")
        rows.append({"estrategia": name, "moeda": unit, "sessoes": len(vals),
                     "lucro_h_mediana": round(statistics.median(vals), 2),
                     "min": round(min(vals), 2), "max": round(max(vals), 2),
                     "amostra": "uma sessão: amostra" if len(vals) == 1 else ("poucas sessões" if len(vals) < 3 else "")})
    rows.sort(key=lambda r: (r["moeda"], -r["lucro_h_mediana"]))
    return rows


def a_mecanicas(p: dict) -> dict:
    """Catálogo de mecânicas de farm com mestres do atlas, ícones do jogo e preços das saídas por liga."""
    from src.farm import mecanicas
    return mecanicas.catalogo(com_precos=p.get("precos", True) is not False)


def a_estrategias(p: dict) -> dict:
    from src.farm import mecanicas
    return mecanicas.estrategias()


def a_estrategia_salvar(p: dict) -> dict:
    from src.farm import mecanicas
    st = p.get("estrategia") if isinstance(p.get("estrategia"), dict) else p
    return {"salva": mecanicas.salvar(dict(st))}


def a_estrategia_apagar(p: dict) -> dict:
    from src.farm import mecanicas
    sid = str(p.get("id") or "").strip()
    if not sid:
        raise ValueError("falta o id da estratégia")
    return {"apagada": mecanicas.apagar(sid), "id": sid}


def a_atlas(p: dict) -> dict:
    """Relê mestres, subárvores e arte do cliente do jogo (refazer:true força)."""
    from src.farm import gamedata
    d = gamedata.atlas(refresh=bool(p.get("refazer")))
    return {"versao_jogo": d["versao_jogo"], "mestres": [m["id"] for m in d["mestres"]],
            "subarvores": [s["id"] for s in d["subarvores"]], "imagens": len(d["arte"])}


ACTIONS = {
    "mecanicas": a_mecanicas, "estrategias": a_estrategias, "estrategia_salvar": a_estrategia_salvar,
    "estrategia_apagar": a_estrategia_apagar, "atlas": a_atlas,
    "ligas": a_ligas, "historico": a_historico, "janelas": a_janelas, "recorrentes": a_recorrentes,
    "valorizacao": a_valorizacao, "altas": a_altas, "compras": a_compras, "retrato": a_retrato, "sinais": a_sinais,
    "ranking_saidas": a_ranking_saidas, "sessao": a_sessao, "sessoes": a_sessoes,
}


def handle(action: str, params: dict | None) -> dict:
    fn = ACTIONS.get(str(action or "").strip())
    if not fn:
        raise ValueError(f"ação desconhecida: {action!r}. Ações: {', '.join(ACTIONS)}")
    with _lock:
        return fn(params if isinstance(params, dict) else {})
