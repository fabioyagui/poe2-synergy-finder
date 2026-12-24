"""Preços da aba Farm: lê os retratos do exchange e as ligas passadas do cache do Finder e grava data/prices.json.

Uso, na raiz do projeto: python calc/ui/modules/farm/build_prices.py

Não vai à rede: os retratos e a história diária das moedas vêm de track.py (ou START_FARM_RETRATOS.bat) e o histórico, de
`python -m src.farm.detector historico "<liga>"`. A liga é a do retrato mais novo. O início dela sai de
conhecimento/mecanicas/_ligas.json, pelo nome; sem ele, não há dia de liga nem comparação com as ligas passadas.
Todo preço está em divine; `rates` diz quantos exalted e chaos valiam 1 divine em cada retrato.
"""
from __future__ import annotations

import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))
from src.farm import detector  # noqa: E402

OUT = Path(__file__).resolve().parent / "data" / "prices.json"
LEAGUES = ROOT / "conhecimento" / "mecanicas" / "_ligas.json"
STEP_H = 12        # um ponto da linha a cada 12 h, contados do último retrato para trás
MAX_POINTS = 30    # além disso o passo dobra
AHEAD = 7          # ligas passadas: do mesmo dia de liga até 7 dias depois


def _offline(*_a, **_k):
    raise RuntimeError("build_prices.py não vai à rede: falta o dado no cache")


detector._get = _offline  # history() baixaria o que falta no cache; aqui isso é erro


def when(hora: str) -> datetime:
    return datetime.strptime(hora, "%Y-%m-%dT%H%MZ").replace(tzinfo=timezone.utc)


def iso(d: datetime) -> str:
    return d.strftime("%Y-%m-%dT%H:%M:00Z")


def sig(v, n: int = 4):
    return None if v is None else float(f"{v:.{n}g}")


def newest_league() -> str:
    last = [max(d.glob("*.json"), key=lambda p: p.name) for d in detector.SNAP_DIR.glob("*") if any(d.glob("*.json"))]
    if not last:
        sys.exit(f'Sem retratos em {detector.SNAP_DIR}. Rode antes: python -m src.farm.detector retrato "<liga>"')
    return json.loads(max(last, key=lambda p: p.name).read_text(encoding="utf-8"))["liga"]


def league_start(league: str) -> str | None:
    if not LEAGUES.exists():
        return None
    d = json.loads(LEAGUES.read_text(encoding="utf-8"))
    return next((x.get("inicio") for x in [d.get("atual") or {}, *(d.get("historico") or [])] if x.get("nome") == league), None)


def pick(snaps: list[dict]) -> list[dict]:
    """Os retratos da linha: o último, um a cada passo para trás e o primeiro."""
    end, first = when(snaps[-1]["hora"]), when(snaps[0]["hora"])
    step = STEP_H
    while (end - first) / timedelta(hours=step) > MAX_POINTS:
        step *= 2
    keep, t = {0, len(snaps) - 1}, end
    while t > first:
        keep.add(min(range(len(snaps)), key=lambda i: abs(when(snaps[i]["hora"]) - t)))
        t -= timedelta(hours=step)
    return [snaps[i] for i in sorted(keep)]


def past_league(name: str, day: int) -> tuple[dict, dict]:
    """O que cada item fez a partir do mesmo dia de liga: preço no dia, preço AHEAD dias depois, volume no dia."""
    data = detector.history(name)
    halved = {r["item"]: r["dia_metade"] for r in detector.windows(data)["itens"]}
    jumps = {r["item"]: (r["dia_maior"], r["maior_alta"]) for r in detector.spikes(data)}
    rows = {"Divine Orb": {"a": 1, "b": 1}}  # a moeda de conta não vem no histórico; em divine vale 1 por definição
    for item, it in data["items"].items():
        a, b = it["div"].get(day), it["div"].get(day + AHEAD)
        row = {"a": sig(a), "b": sig(b), "v": sig(it["vol"].get(day), 3) if a else None, "half": halved.get(item)}
        if item in jumps and jumps[item][0] > day:
            row["jump"] = list(jumps[item])
        row = {k: v for k, v in row.items() if v is not None}
        if row:
            rows[item] = row

    def rate(coin):
        s = data["items"].get(coin, {}).get("div", {})
        return [sig(1 / s[d]) if s.get(d) else None for d in (day, day + AHEAD)]

    return {"league": name, "start": data["start"], "ex": rate("Exalted Orb"), "chaos": rate("Chaos Orb")}, rows


COIN_DAYS = 60  # até que dia de liga vão as linhas das ligas passadas


def coins(league: str, start: str | None, snaps: list[dict], past: list[str]) -> dict:
    """Linhas das moedas, em divine: todos os retratos, mais um ponto por dia (meio-dia UTC) nos dias sem retrato.

    `daily` é a mesma moeda por dia de liga, para comparar com as ligas passadas (`past`, na ordem de `leagues`).
    """
    path = detector.HIST_DIR.parent / "currency" / f"{detector._league_dir(league).name}.json"
    daily = json.loads(path.read_text(encoding="utf-8"))["items"] if path.exists() else {}
    names = {n for s in snaps for n, v in s["itens"].items() if v[0] == "Currency" and v[2] >= detector.MIN_BUY_VOLUME}
    covered = {when(s["hora"]).date().isoformat() for s in snaps}
    points = [(when(s["hora"]), s, None) for s in snaps]
    points += [(datetime.fromisoformat(d + "T12:00:00+00:00"), None, d) for d in {d for v in daily.values() for d in v} - covered]
    points.sort(key=lambda p: p[0])
    old = [detector.history(n)["items"] for n in past]

    def price(name, snap, day):
        if name == "Divine Orb":
            return 1
        hit = snap["itens"].get(name) if snap else daily.get(name, {}).get(day)
        return sig(hit[1] if snap else hit[0]) if hit else None

    def by_day(series):
        last = max((k for k, v in series.items() if v and 0 <= k <= COIN_DAYS), default=-1)
        return [sig(series.get(k)) for k in range(last + 1)]

    rows = []
    for name in sorted(names):
        mine = {(date.fromisoformat(d) - date.fromisoformat(start)).days: v[0] for d, v in daily.get(name, {}).items()} if start else {}
        ones = dict.fromkeys(range(COIN_DAYS + 1), 1)
        rows.append({"name": name, "line": [price(name, s, d) for _, s, d in points],
                     "daily": by_day({k: 1 for k in range(max(mine, default=-1) + 1)} if name == "Divine Orb" else mine),
                     "past": [by_day(ones if name == "Divine Orb" else o.get(name, {}).get("div", {})) for o in old]})
    size = max((len(r["daily"]) for r in rows), default=0)
    for r in rows:
        if r["name"] == "Divine Orb":
            r["daily"] = [1] * size
    return {"times": [iso(t) for t, _, _ in points], "leagues": past, "items": rows}


def build() -> dict:
    league = newest_league()
    snaps = detector.load_snapshots(league)
    last, line = snaps[-1], pick(snaps)
    start = league_start(league)
    day = (when(last["hora"]).date() - date.fromisoformat(start)).days if start else None
    past = [past_league(n, day) for n in detector.leagues_cached() if n != league] if day is not None else []

    kinds, seen = {}, {}
    for s in snaps:
        for name, (kind, *_rest) in s["itens"].items():
            kinds[name] = kind
            seen[name] = seen.get(name, 0) + 1
    items = []
    for name in sorted(kinds):
        row = {"name": name, "type": kinds[name], 
               "line": [sig(s["itens"][name][1]) if name in s["itens"] else None for s in line],
               "vol": [sig(s["itens"][name][2], 3) if name in s["itens"] else None for s in line]}
        if seen[name] < len(snaps):
            row["seen"] = seen[name]
        old = [rows.get(name) for _, rows in past]
        if any(old):
            row["past"] = old
        items.append(row)
    rates = [s.get("cotacoes") or {} for s in line]
    return {"format": 1, "source": "poe.ninja", "league": league, "start": start, "day": day, "ahead": AHEAD,
            "lowVolume": detector.MIN_BUY_VOLUME, "minPrice": detector.MIN_PEAK_DIV,
            "snapshots": {"count": len(snaps), "first": iso(when(snaps[0]["hora"])), "last": iso(when(last["hora"]))},
            "times": [iso(when(s["hora"])) for s in line],
            "rates": {"ex": [r.get("exalted") for r in rates], "chaos": [r.get("chaos") for r in rates]},
            "past": [head for head, _ in past], "items": items,
            "coins": coins(league, start, snaps, [head["league"] for head, _ in past])}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    data = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{OUT}: {OUT.stat().st_size / 1024:.0f} KB; {data['league']}, dia {data['day']}, {len(data['items'])} itens, "
          f"{data['snapshots']['count']} retratos ({len(data['times'])} na linha) até {data['snapshots']['last']}; "
          f"ligas passadas: {', '.join(p['league'] for p in data['past']) or 'nenhuma'}")
