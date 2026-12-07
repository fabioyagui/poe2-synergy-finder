"""Detector de janelas de farm (PoE 2) pelos preços do exchange do poe.ninja.

Porte do detector do PoE 1 (2026-12-06). Ideia (decisão do autor, 2026-11-07): um farm rende enquanto a saída é
escassa; quando vira guia ou vídeo, todos o rodam e o preço cai. O detector mede isso de duas formas:

- **Histórico** (`history`, `windows`): o PoE 2 não tem data dumps no poe.ninja (`/poe2/api/data/dumps` = 404). O
  histórico vem do endpoint de detalhes do exchange (`economy/exchange/current/details?league=&type=&id=`): para cada
  item, o par `divine` traz um ponto por dia desde o início da liga, com o preço em divine (`rate`) e o volume
  (`volumePrimaryValue`). Como o preço já vem em divine, não há conversão chaos/divine. Para cada item: pico nos
  primeiros dias, patamar dos dias 30 a 60 e o dia em que caiu para metade do pico (aproximação de quando a fonte
  saturou; não prova que foi por um guia).
- **Ao vivo** (`snapshot`, `signals`): retratos do overview do exchange guardados com a hora; um sinal é uma saída
  cara em divine cujo preço ainda não caiu e cujo volume cresce, comparada com o mesmo item nas ligas anteriores no
  mesmo dia de liga.

Limites: o poe.ninja só guarda as ligas da versão atual (em 2026-12-06: Runes of Aldur e Forbidden Rites); as ligas
antigas somem (`oldEconomyLeagues` vazio). O atlas do PoE 2 não tem export da GGG, então a parte de atlas do PoE 1
não foi portada.

Nada aqui é lucro por hora: é preço de saída. O lucro só vem de sessão medida (`private/farm/sessoes.md`).
"""
from __future__ import annotations

import json
import re
import statistics
import time
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from src import storage

BASE = "https://poe.ninja/poe2/api"
USER_AGENT = "poe2-synergy-finder (pesquisa local)"
HIST_DIR = storage.DATA / "cache" / "farm" / "history"
SNAP_DIR = storage.DATA / "cache" / "farm" / "snapshots"
HIST_FORMAT = 1

# Tipos do exchange do PoE 2 com linhas (conferido na Forbidden Rites em 2026-12-06). Omens = "Ritual".
# Devolvem 0 linhas: Omens, Essence, SoulCore, Rune, Idol, Waystones, Tablets, UniqueTablets, PrecursorTablets, Talismans.
LIVE_TYPES = (
    "Currency", "Fragments", "Abyss", "UncutGems", "LineageSupportGems", "Essences", "SoulCores", "Idols", "Runes",
    "Ritual", "Expedition", "Delirium", "Breach", "Verisium",
)
EARLY_DAYS = 7          # pico procurado nos dias 0..6 de liga
PLATEAU = (30, 60)      # patamar de comparação
MIN_PEAK_DIV = 0.05     # abaixo disso o item não paga farm nenhum
MIN_BUY_VOLUME = 10     # volume (em divine) abaixo disso no dia da compra: preço sem quem venda de verdade
PAUSE = 0.25            # segundos entre pedidos de detalhe (educação com o poe.ninja)


# ---------- rede ----------

def _get(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _json(url: str):
    return json.loads(_get(url))


def overview(league: str, kind: str, fetch=None) -> dict:
    fetch = fetch or _json
    return fetch(f"{BASE}/economy/exchange/current/overview?" + urllib.parse.urlencode({"league": league, "type": kind}))


def details(league: str, kind: str, details_id: str, fetch=None) -> dict:
    fetch = fetch or _json
    return fetch(f"{BASE}/economy/exchange/current/details?"
                 + urllib.parse.urlencode({"league": league, "type": kind, "id": details_id}))


PERMANENT = re.compile(r"^(standard|hardcore)$|\bhc\b|hardcore|ruthless|\bssf\b|solo self-found", re.I)


def leagues(state: dict | None = None) -> list[str]:
    """Ligas de desafio softcore com economia no poe.ninja, da mais nova para a mais antiga."""
    if state is None:
        from src import ninja
        state = ninja.index_state()
    names = [lg.get("name", "") for lg in (state.get("economyLeagues") or []) + (state.get("oldEconomyLeagues") or [])]
    return [n for n in names if n and not PERMANENT.search(n)]


def current_league(state: dict | None = None) -> str:
    """A liga de desafio softcore atual (a primeira da lista do poe.ninja)."""
    names = leagues(state)
    if not names:
        raise ValueError("poe.ninja sem liga de desafio aberta (entre ligas?); passe a liga pelo nome")
    return names[0]


# ---------- histórico ----------

def _day_key(ts: str) -> str:
    return str(ts)[:10]


def parse_details(data: dict) -> dict[str, tuple[float, float]]:
    """{AAAA-MM-DD: (preço em divine, volume)} do par divine de uma resposta de detalhes."""
    pair = next((p for p in data.get("pairs") or [] if p.get("id") == "divine"), None)
    out = {}
    for h in (pair or {}).get("history") or []:
        rate = h.get("rate")
        if isinstance(rate, (int, float)) and rate > 0:
            out[_day_key(h.get("timestamp"))] = (float(rate), float(h.get("volumePrimaryValue") or 0))
    return out


def _cache_path(league: str) -> Path:
    return HIST_DIR / (re.sub(r"[^A-Za-z0-9_.-]", "_", league) + ".json")


def leagues_cached() -> list[str]:
    """Ligas com histórico completo no cache, da mais antiga para a mais nova."""
    out = []
    for f in sorted(HIST_DIR.glob("*.json")) if HIST_DIR.exists() else []:
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if d.get("complete", True) and d.get("league"):
            out.append((d.get("start") or "", d["league"]))
    return [name for _, name in sorted(out)]


def _decode(data: dict) -> dict:
    for it in data["items"].values():
        it["div"] = {int(k): v for k, v in it["div"].items()}
        it["vol"] = {int(k): v for k, v in it.get("vol", {}).items()}
    return data


def build_history(raw: dict[str, dict], league: str) -> dict:
    """{nome: {"type", "dias": {data: (div, vol)}}} -> {"league", "start", "items": {nome: {"type", "div", "vol"}}}.

    Dia 0 = o dia mais antigo entre todos os itens (o início da liga no poe.ninja).
    """
    days = [d for it in raw.values() for d in it["dias"]]
    if not days:
        raise ValueError(f"{league}: nenhum histórico no exchange")
    start = min(days)
    d0 = date.fromisoformat(start)
    items = {}
    for name, it in raw.items():
        div, vol = {}, {}
        for d, (v, n) in it["dias"].items():
            k = (date.fromisoformat(d) - d0).days
            div[k], vol[k] = v, n
        if div:
            items[name] = {"type": it["type"], "div": div, "vol": vol}
    return {"league": league, "start": start, "items": items}


def history(league: str, refresh: bool = False, types=LIVE_TYPES, fetch=None, sleep=None, log=None) -> dict:
    """Série diária da liga em divine (cache em data/cache/farm/history/<liga>.json).

    Primeiro uso: um pedido de overview por tipo e um de detalhe por item (centenas; alguns minutos). O cache
    parcial é gravado a cada 50 itens e retomado se a coleta parar. `refresh=True` refaz (liga ainda aberta).
    """
    cache = _cache_path(league)
    partial: dict[str, dict] = {}
    if cache.exists():
        data = json.loads(cache.read_text(encoding="utf-8"))
        if data.get("format") == HIST_FORMAT and data.get("complete") and not refresh:
            return _decode(data)
        if data.get("format") == HIST_FORMAT and not data.get("complete") and not refresh:
            partial = data.get("raw") or {}
    sleep = time.sleep if sleep is None else sleep
    HIST_DIR.mkdir(parents=True, exist_ok=True)

    def save(raw, complete=False, extra=None):
        body = {"format": HIST_FORMAT, "complete": complete, "league": league,
                "fetched": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")}
        if complete:
            body.update(extra)
        else:
            body["raw"] = raw
        tmp = cache.with_suffix(".part")
        tmp.write_text(json.dumps(body, ensure_ascii=False), encoding="utf-8")
        tmp.replace(cache)

    raw = dict(partial)
    n = 0
    for kind in types:
        try:
            ov = overview(league, kind, fetch)
        except Exception as e:  # noqa: BLE001 - tipo sem dado não derruba a coleta
            if log:
                log(f"{kind}: overview falhou ({e})")
            continue
        listed = {line.get("id") for line in ov.get("lines") or []}
        for item in ov.get("items") or []:
            name, did = item.get("name"), item.get("detailsId")
            if not name or not did or item.get("id") not in listed or name in raw or name == "Divine Orb":
                continue
            try:
                days = parse_details(details(league, kind, did, fetch))
            except Exception as e:  # noqa: BLE001
                if log:
                    log(f"{name}: detalhe falhou ({e})")
                continue
            raw[name] = {"type": kind, "dias": days}
            n += 1
            if n % 50 == 0:
                save(raw)
                if log:
                    log(f"{n} itens novos ({len(raw)} no total)")
            sleep(PAUSE)
    data = build_history(raw, league)
    save(raw, complete=True, extra={k: data[k] for k in ("start", "items")})
    data["format"], data["complete"] = HIST_FORMAT, True
    return data


def item_window(div: dict[int, float]) -> dict | None:
    """Janela de um item: pico dos primeiros dias em divine, patamar, razão e o dia em que caiu à metade."""
    early = {d: v for d, v in div.items() if d < EARLY_DAYS}
    if not early:
        return None
    peak_day = max(sorted(early), key=early.get)  # empate: o primeiro dia
    peak = early[peak_day]
    plateau_vals = [v for d, v in div.items() if PLATEAU[0] <= d <= PLATEAU[1]]
    plateau = statistics.median(plateau_vals) if plateau_vals else None
    half_day = next((d for d in sorted(div) if d > peak_day and div[d] <= peak / 2), None)
    return {
        "pico_div": round(peak, 4), "dia_pico": peak_day,
        "patamar_div": round(plateau, 4) if plateau is not None else None,
        "razao": round(peak / plateau, 2) if plateau else None,
        "dia_metade": half_day,
    }


def _median(vals, digits: int = 1):
    vals = [v for v in vals if v is not None]
    return round(statistics.median(vals), digits) if vals else None


def windows(data: dict, min_peak_div: float = MIN_PEAK_DIV, min_ratio: float = 2.0) -> dict:
    """Itens que começaram caros e caíram (razão pico/patamar >= min_ratio) e o resumo por tipo."""
    rows = []
    for name, it in data["items"].items():
        w = item_window(it["div"])
        if not w or w["pico_div"] < min_peak_div or not w["razao"] or w["razao"] < min_ratio:
            continue
        early_vol = [v for d, v in it.get("vol", {}).items() if d < EARLY_DAYS]
        rows.append({"item": name, "tipo": it["type"], **w,
                     "volume_inicio": round(statistics.median(early_vol)) if early_vol else None})
    rows.sort(key=lambda r: -(r["pico_div"] - (r["patamar_div"] or 0)))
    by_type: dict[str, list] = {}
    for r in rows:
        by_type.setdefault(r["tipo"], []).append(r)
    resumo = {
        t: {"itens": len(rs),
            "dia_metade_mediana": _median([r["dia_metade"] for r in rs]),
            "razao_mediana": _median([r["razao"] for r in rs])}
        for t, rs in sorted(by_type.items(), key=lambda kv: -len(kv[1]))
    }
    return {"liga": data["league"], "inicio": data["start"], "criterio": {"pico_min_div": min_peak_div,
            "razao_min": min_ratio, "dias_pico": EARLY_DAYS, "patamar_dias": list(PLATEAU)},
            "dia_metade_mediana": _median([r["dia_metade"] for r in rows]),
            "por_tipo": resumo, "itens": rows}


def recurring(league_names: list[str], min_leagues: int = 2, **kw) -> list[dict]:
    """Itens que abriram janela em várias ligas: a lista do que vigiar no dia 1 da liga nova."""
    seen: dict[str, list] = {}
    for lg in league_names:
        for r in windows(history(lg), **kw)["itens"]:
            seen.setdefault(r["item"], []).append({"liga": lg, **r})
    out = []
    for name, rs in seen.items():
        if len(rs) < min_leagues:
            continue
        out.append({"item": name, "tipo": rs[0]["tipo"], "ligas": [r["liga"] for r in rs],
                    "pico_div_mediana": _median([r["pico_div"] for r in rs], 3),
                    "patamar_div_mediana": _median([r["patamar_div"] for r in rs], 3),
                    "dia_metade_mediana": _median([r["dia_metade"] for r in rs])})
    out.sort(key=lambda r: (-len(r["ligas"]), -(r["pico_div_mediana"] or 0)))
    return out


def baseline(league_names: list[str]) -> dict[str, dict[int, float]]:
    """{item: {dia: preço mediano em divine nas ligas dadas}}, para comparar a liga ao vivo no mesmo dia."""
    acc: dict[str, dict[int, list]] = {}
    for lg in league_names:
        for name, it in history(lg)["items"].items():
            for d, v in it["div"].items():
                if d <= PLATEAU[1]:
                    acc.setdefault(name, {}).setdefault(d, []).append(v)
    return {n: {d: statistics.median(vs) for d, vs in ds.items()} for n, ds in acc.items()}


# ---------- ao vivo ----------

def _league_dir(league: str) -> Path:
    return SNAP_DIR / re.sub(r"[^A-Za-z0-9_.-]", "_", league)


def snapshot(league: str, types=LIVE_TYPES, fetch=None) -> Path:
    """Guarda um retrato do exchange da liga: {"liga", "hora", "tipos", "itens": {nome: [tipo, divine, volume]}}."""
    items, kinds, rates = {}, {}, None
    for kind in types:
        try:
            data = overview(league, kind, fetch)
        except Exception:  # noqa: BLE001
            continue
        names = {i.get("id"): i.get("name") for i in data.get("items", [])}
        rates = rates or (data.get("core") or {}).get("rates")
        for line in data.get("lines", []):
            name, value = names.get(line.get("id")), line.get("primaryValue")
            if name and isinstance(value, (int, float)) and value > 0:
                items[name] = [kind, float(value), float(line.get("volumePrimaryValue") or 0)]
                kinds[kind] = kinds.get(kind, 0) + 1
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H%MZ")
    out = _league_dir(league)
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"{now}.json"
    path.write_text(json.dumps({"liga": league, "hora": now, "moeda": "divine", "cotacoes": rates, "tipos": kinds,
                                "itens": items}, ensure_ascii=False), encoding="utf-8")
    return path


def watch(league: str | None = None, hours: float = 3.0, days: float = 7.0, fetch=None, sleep=None, log=print) -> int:
    """Retrato a cada `hours` horas durante `days` dias (início de liga). Falha de rede não para o laço."""
    sleep = sleep or time.sleep
    if hours <= 0 or days <= 0:
        raise ValueError("horas e dias precisam ser positivos")
    runs = max(1, int(days * 24 / hours) + 1)
    for n in range(runs):
        try:
            lg = league or current_league()
            path = snapshot(lg, fetch=fetch)
            data = json.loads(path.read_text(encoding="utf-8"))
            log(f"[{n + 1}/{runs}] {data['hora']} {lg}: {len(data['itens'])} itens; tipos sem dado: "
                f"{', '.join(t for t in LIVE_TYPES if t not in data['tipos']) or 'nenhum'}")
        except Exception as e:  # noqa: BLE001 - rede instável não derruba a coleta
            log(f"[{n + 1}/{runs}] falhou: {e}")
        if n + 1 < runs:
            sleep(hours * 3600)
    return runs


def load_snapshots(league: str) -> list[dict]:
    d = _league_dir(league)
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(d.glob("*.json"))] if d.exists() else []


def signals(league: str, start: str, base: dict[str, dict[int, float]] | None = None,
            snaps: list[dict] | None = None, min_div: float = MIN_PEAK_DIV, limit: int = 30) -> dict:
    """Sinais da liga ao vivo a partir dos retratos guardados.

    `start` é a data de início da liga (AAAA-MM-DD). Para cada item do último retrato: preço em divine, variação de
    preço e de volume desde o primeiro retrato, e a razão contra o histórico no mesmo dia de liga (`base`).
    Sinal = caro (>= min_div), preço não caiu mais de 20% e volume subiu; ordenado por valor x volume.
    """
    snaps = snaps if snaps is not None else load_snapshots(league)
    if not snaps:
        return {"liga": league, "erro": "sem retratos; rode retrato primeiro"}
    first, last = snaps[0], snaps[-1]
    day = (datetime.strptime(last["hora"][:10], "%Y-%m-%d").date() - date.fromisoformat(start)).days
    rows = []
    for name, (kind, v, vol) in last["itens"].items():
        if v < min_div or name in ("Divine Orb",):
            continue
        prev = first["itens"].get(name)
        dv = (v / prev[1] - 1) if prev and prev[1] else None
        dvol = (vol / prev[2] - 1) if prev and prev[2] else None
        hist = (base or {}).get(name, {})
        h = hist.get(day) or (hist.get(min(hist, key=lambda k: abs(k - day))) if hist else None)
        row = {"item": name, "tipo": kind, "div": round(v, 3), "volume": round(vol),
               "var_preco": round(dv, 2) if dv is not None else None,
               "var_volume": round(dvol, 2) if dvol is not None else None,
               "x_historico": round(v / h, 2) if h else None}
        row["sinal"] = bool(len(snaps) > 1 and (dv is None or dv > -0.2) and (dvol is None or dvol > 0))
        rows.append(row)
    rows.sort(key=lambda r: (not r["sinal"], -(r["div"] * min(r["volume"], 1000))))
    out = {"liga": league, "dia_de_liga": day, "retratos": len(snaps), "de": first["hora"], "ate": last["hora"],
           "itens": rows[:limit]}
    if len(snaps) < 2:
        out["aviso"] = "um retrato só: sem variação de preço e volume; nenhum item vira sinal"
    return out


# ---------- valorização (comprar cedo, vender depois) e altas de insumo ----------

def _at(s: dict[int, float], d: int, tol: int = 2):
    if d in s:
        return s[d]
    near = [k for k in s if abs(k - d) <= tol]
    return s[min(near, key=lambda k: abs(k - d))] if near else None


def appreciation(data: dict, buy: tuple[int, int] = (1, 2), horizons=(7, 14, 30), min_div: float = 0.02) -> list[dict]:
    """Quanto rendeu, em divine, comprar cada item nos dias `buy` e vender em cada horizonte.

    `x_div` > 1 = rendeu mais que guardar divine. O volume do dia da compra vai junto; `liquidez_baixa` marca compra
    com volume abaixo de MIN_BUY_VOLUME (na Runes of Aldur, as maiores valorizações tinham volume 0 no dia 1-2: o
    preço existia, a oferta não). A taxa do exchange fica de fora.
    """
    rows = []
    for name, it in data["items"].items():
        s = it["div"]
        pts = [s[d] for d in range(buy[0], buy[1] + 1) if d in s]
        if not pts:
            continue
        b = statistics.median(pts)
        if b < min_div:
            continue
        vols = [it.get("vol", {}).get(d) for d in range(buy[0], buy[1] + 1)]
        row = {"item": name, "tipo": it["type"], "compra_div": round(b, 4),
               "volume_compra": _median(vols, 0)}
        row["liquidez_baixa"] = (row["volume_compra"] or 0) < MIN_BUY_VOLUME
        for h in horizons:
            p = _at(s, h)
            row[f"x_div_d{h}"] = round(p / b, 2) if p else None
        later = {d: v for d, v in s.items() if 3 <= d <= 45}
        if later:
            best = max(sorted(later), key=later.get)
            row["dia_max"] = best
            row["x_div_max"] = round(later[best] / b, 2)
        rows.append(row)
    rows.sort(key=lambda r: -(r.get(f"x_div_d{horizons[1]}") or 0))
    return rows


def spikes(data: dict, from_day: int = 3, to_day: int = 45, jump: float = 0.5, span: int = 2,
           min_div: float = MIN_PEAK_DIV) -> list[dict]:
    """Altas bruscas depois do começo: preço em divine subiu `jump` (50%) em `span` dias.

    Num insumo de farm (fragmento, omen, catalisador de mecânica), a alta marca o dia em que muita gente passou a
    rodar a estratégia ou a receita: um guia ou vídeo, uma descoberta ou um patch. No PoE 1 a alta do insumo veio
    dias depois do guia, quando a estratégia se espalhou. Devolve a primeira e a maior alta de cada item.
    """
    out = []
    start = date.fromisoformat(data["start"])
    for name, it in data["items"].items():
        s = it["div"]
        hits = []
        for d in range(from_day, to_day + 1):
            a, b = s.get(d - span), s.get(d)
            if a and b and a >= min_div / 2 and b >= min_div and b / a - 1 >= jump:
                hits.append((d, a, b))
        if not hits:
            continue
        first = hits[0]
        big = max(hits, key=lambda h: h[2] / h[1])
        out.append({"item": name, "tipo": it["type"], "dia": first[0],
                    "data": (start + timedelta(days=first[0])).isoformat(), "alta": round(first[2] / first[1] - 1, 2),
                    "dia_maior": big[0], "data_maior": (start + timedelta(days=big[0])).isoformat(),
                    "maior_de_div": round(big[1], 3), "maior_para_div": round(big[2], 3),
                    "maior_alta": round(big[2] / big[1] - 1, 2)})
    out.sort(key=lambda r: r["dia"])
    return out


def recurring_buys(league_names: list[str], horizon: int = 14, min_x: float = 1.3, min_leagues: int = 2,
                   **kw) -> list[dict]:
    """Itens que valorizaram em divine (x_div no horizonte >= min_x) em várias ligas: lista de compra do dia 1."""
    seen: dict[str, list] = {}
    for lg in league_names:
        for r in appreciation(history(lg), **kw):
            seen.setdefault(r["item"], []).append({"liga": lg, **r})
    key = f"x_div_d{horizon}"
    out = []
    for name, rs in seen.items():
        good = [r for r in rs if (r.get(key) or 0) >= min_x and not r.get("liquidez_baixa")]
        if len(good) < min_leagues:
            continue
        out.append({"item": name, "tipo": rs[0]["tipo"], "ligas_ok": [r["liga"] for r in good],
                    "ligas_vistas": len(rs),
                    "compra_div_mediana": _median([r["compra_div"] for r in rs], 3),
                    f"x_div_d{horizon}_mediana": _median([r.get(key) for r in rs], 2),
                    "x_div_max_mediana": _median([r.get("x_div_max") for r in rs], 2),
                    "dia_max_mediana": _median([r.get("dia_max") for r in rs])})
    out.sort(key=lambda r: (-len(r["ligas_ok"]), -(r[f"x_div_d{horizon}_mediana"] or 0)))
    return out


def output_ranking(league_names: list[str], horizon: int = 14, min_x: float = 1.3) -> list[dict]:
    """Junta, por item, os três sinais das ligas passadas: abriu janela (caro no começo e caiu), valorizou em divine
    (comprar nos dias 1-2 e vender no dia `horizon` deu >= `min_x`, com volume na compra) e teve alta brusca.

    Ordem, sem nota inventada: número de ligas com algum sinal, depois número de sinais, depois o pico mediano em
    divine. Os números de cada sinal vão junto para conferir.
    """
    seen: dict[str, dict] = {}
    key = f"x_div_d{horizon}"

    def row(r):
        return seen.setdefault(r["item"], {"item": r["item"], "tipo": r["tipo"], "pico": [], "metade": [], "x": [],
                                           "janela": 0, "valorizou": 0, "alta": 0, "ligas": set()})

    for lg in league_names:
        data = history(lg)
        for r in windows(data)["itens"]:
            x = row(r)
            x["janela"] += 1; x["pico"].append(r["pico_div"]); x["metade"].append(r["dia_metade"]); x["ligas"].add(lg)
        for r in appreciation(data):
            if (r.get(key) or 0) >= min_x and not r.get("liquidez_baixa"):
                x = row(r)
                x["valorizou"] += 1; x["x"].append(r[key]); x["ligas"].add(lg)
        for r in spikes(data):
            x = row(r)
            x["alta"] += 1; x["ligas"].add(lg)
    out = []
    for r in seen.values():
        out.append({"item": r["item"], "tipo": r["tipo"], "ligas_com_sinal": len(r["ligas"]),
                    "sinais": r["janela"] + r["valorizou"] + r["alta"], "janela": r["janela"],
                    "valorizou": r["valorizou"], "alta": r["alta"],
                    "pico_div_mediana": _median(r["pico"], 3), "dia_metade_mediana": _median(r["metade"]),
                    f"x_div_d{horizon}_mediana": _median(r["x"], 2)})
    out.sort(key=lambda r: (-r["ligas_com_sinal"], -r["sinais"], -(r["pico_div_mediana"] or 0)))
    return out


# ---------- linha de comando ----------

def main(argv=None):
    import argparse
    import sys
    ap = argparse.ArgumentParser(prog="python -m src.farm.detector", description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("ligas", help="ligas de desafio com economia no poe.ninja")
    s = sub.add_parser("historico", help="baixa (ou refaz) o histórico de uma liga")
    s.add_argument("liga"); s.add_argument("--refazer", action="store_true")
    s = sub.add_parser("janelas", help="janelas de uma liga")
    s.add_argument("liga"); s.add_argument("--limite", type=int, default=25)
    s = sub.add_parser("recorrentes", help="itens que abriram janela em várias ligas")
    s.add_argument("ligas", nargs="+"); s.add_argument("--min", type=int, default=2)
    s.add_argument("--limite", type=int, default=40)
    s = sub.add_parser("valorizacao", help="retorno de comprar nos dias 1-2 e vender depois")
    s.add_argument("liga"); s.add_argument("--limite", type=int, default=30)
    s = sub.add_parser("altas", help="altas bruscas de preço numa liga")
    s.add_argument("liga"); s.add_argument("--limite", type=int, default=40)
    s = sub.add_parser("compras", help="itens que valorizaram em divine em várias ligas (lista do dia 1)")
    s.add_argument("ligas", nargs="+"); s.add_argument("--min", type=int, default=2)
    s.add_argument("--limite", type=int, default=40)
    s = sub.add_parser("ranking", help="ranking de saídas pelas ligas passadas")
    s.add_argument("ligas", nargs="+"); s.add_argument("--limite", type=int, default=30)
    s = sub.add_parser("retrato", help="guarda um retrato do exchange ao vivo (sem liga: a liga de desafio atual)")
    s.add_argument("liga", nargs="?")
    s = sub.add_parser("vigiar", help="retrato a cada N horas durante D dias (início de liga)")
    s.add_argument("liga", nargs="?"); s.add_argument("--horas", type=float, default=3.0)
    s.add_argument("--dias", type=float, default=7.0)
    s = sub.add_parser("sinais", help="sinais da liga ao vivo")
    s.add_argument("liga"); s.add_argument("--inicio", required=True); s.add_argument("--base", nargs="*", default=[])
    s.add_argument("--limite", type=int, default=30)
    a = ap.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")
    if a.cmd == "ligas":
        out = leagues()
    elif a.cmd == "historico":
        data = history(a.liga, refresh=a.refazer, log=lambda m: print(m, file=sys.stderr))
        out = {"liga": a.liga, "inicio": data["start"], "itens": len(data["items"])}
    elif a.cmd == "janelas":
        out = windows(history(a.liga)); out["itens"] = out["itens"][:a.limite]
    elif a.cmd == "recorrentes":
        out = recurring(a.ligas, min_leagues=a.min)[:a.limite]
    elif a.cmd == "valorizacao":
        out = appreciation(history(a.liga))[:a.limite]
    elif a.cmd == "altas":
        out = sorted(spikes(history(a.liga)), key=lambda r: -r["maior_alta"])[:a.limite]
    elif a.cmd == "compras":
        out = recurring_buys(a.ligas, min_leagues=a.min)[:a.limite]
    elif a.cmd == "ranking":
        out = output_ranking(a.ligas)[:a.limite]
    elif a.cmd == "vigiar":
        out = {"retratos": watch(a.liga, a.horas, a.dias)}
    elif a.cmd == "retrato":
        league = a.liga or current_league()
        out = {"liga": league, "arquivo": str(snapshot(league))}
    else:
        out = signals(a.liga, a.inicio, base=baseline(a.base) if a.base else None, limit=a.limite)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
