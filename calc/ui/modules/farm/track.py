"""Atualiza os preços da aba Farm: um retrato novo do exchange do poe.ninja, a história diária das moedas e os dados da tela.

Uso, na raiz do projeto: python calc/ui/modules/farm/track.py [--moedas]

A página local chama este arquivo sozinha quando o último retrato passa de 3 h (ui/serve.py, /local/farm/update).
A história diária (um pedido por moeda, com pausa) cobre os dias em que o PC ficou desligado; é refeita a cada 12 h,
ou agora com --moedas. O que falhar mantém o que já estava guardado.
"""
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path.insert(0, str(ROOT))
from src.farm import detector  # noqa: E402

COINS = detector.HIST_DIR.parent / "currency"
FRESH_H = 12
MIN_VOLUME = 10  # em divine; abaixo disso o preço é de quase ninguém


def coin_history(league: str, force: bool = False) -> str:
    path = COINS / f"{detector._league_dir(league).name}.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"items": {}}
    if not force and time.time() - old.get("fetched", 0) < FRESH_H * 3600:
        return f"{len(old['items'])} moedas em dia"
    view = detector.overview(league, "Currency")
    volume = {x.get("id"): x.get("volumePrimaryValue") or 0 for x in view.get("lines") or []}
    items, failed = dict(old["items"]), 0
    for it in view.get("items") or []:
        name, key = it.get("name"), it.get("detailsId")
        if not name or not key or name == "Divine Orb" or volume.get(it.get("id"), 0) < MIN_VOLUME:
            continue
        try:
            days = detector.parse_details(detector.details(league, "Currency", key))
            if days:
                items[name] = {**items.get(name, {}), **{d: list(v) for d, v in days.items()}}
        except Exception:  # noqa: BLE001 - uma moeda sem resposta não derruba as outras
            failed += 1
            if failed >= 5:  # o site está fora ou recusando: para de insistir
                break
        time.sleep(detector.PAUSE)
    if items and failed < 5:
        COINS.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".part")
        tmp.write_text(json.dumps({"league": league, "fetched": time.time(), "items": items}, ensure_ascii=False), encoding="utf-8")
        tmp.replace(path)
    return f"{len(items)} moedas, {failed} sem resposta"


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    league = detector.current_league()
    path = detector.snapshot(league)
    count = len(json.loads(path.read_text(encoding="utf-8"))["itens"])
    if not count:  # sem rede o detector grava um retrato vazio, que estragaria a linha
        path.unlink()
        sys.exit("o poe.ninja não respondeu: nada mudou")
    print(f"{league}: retrato com {count} itens")
    try:
        print(coin_history(league, "--moedas" in sys.argv))
    except Exception as e:  # noqa: BLE001 - o retrato já está guardado
        print(f"história das moedas não atualizada: {type(e).__name__}")
    subprocess.run([sys.executable, str(HERE / "build_prices.py")], check=True, cwd=ROOT)
    print(datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"))


if __name__ == "__main__":
    main()
