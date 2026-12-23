"""Escala das linhas de mod: grava em gamedata/<versão>/itemmap.json os campos `scalability`, `high_precision` e
`default_high_precision`, que o porte de `itemLib.applyRange` (crates/calc-items/src/range.rs) consulta.

Uso: python calc/tools/items/build_scalability.py [--versao 1.0]      (o `build_itemmap.py` chama `collect`)

Roda `dump_scalability.lua` no PoB sem janela. Nada é calculado em Python: `scalability` é `data.modScalability`
(Data/ModScalability.lua; cada entrada "1"/"0" = isScalable, mais "|formato" para cada formato) e `high_precision` é
`data.highPrecisionMods` (Modules/Data.lua) com a chave "<mod do PoB>:<tipo>".
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
FINDER = CALC.parent


def collect() -> dict:
    cfg = json.loads((FINDER / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    src, runtime = Path(cfg["pob_src_path"]), Path(cfg["runtime_dll_path"])
    env = os.environ.copy()
    env["LUA_PATH"] = ";".join([str(runtime / "lua" / "?.lua"), str(runtime / "lua" / "?" / "init.lua"), env.get("LUA_PATH", ""), ";;"])
    env["LUA_CPATH"] = ";".join([str(runtime / "?.dll"), str(runtime / "lib" / "?.dll"), env.get("LUA_CPATH", ""), ";;"])
    with tempfile.TemporaryDirectory(prefix="pob-escala-") as tmp:
        res = Path(tmp) / "resposta.json"
        run = subprocess.run([cfg["luajit_path"], str(HERE / "dump_scalability.lua"), str(res)], cwd=str(src), env=env,
                             capture_output=True, text=True, encoding="utf-8", errors="replace", stdin=subprocess.DEVNULL)
        if not res.exists():
            raise SystemExit(f"dump_scalability.lua falhou ({run.returncode}):\n{run.stderr[-3000:]}")
        raw = json.loads(res.read_text(encoding="utf-8"))
    raw["source"] = f"{src.parent.name}: Data/ModScalability.lua (data.modScalability) e Modules/Data.lua (data.highPrecisionMods)"
    return raw


def merge(out: dict, raw: dict) -> None:
    out["scalability"] = raw["scalability"]
    out["high_precision"] = raw["high_precision"]
    out["default_high_precision"] = raw["default_high_precision"]
    out.setdefault("source", {})["scalability"] = raw["source"]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    path = CALC / "gamedata" / args.versao / "itemmap.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    merge(data, collect())
    path.write_text(json.dumps(data, ensure_ascii=False, indent=None, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{path.relative_to(CALC)}: scalability com {len(data['scalability'])} chaves, high_precision com {len(data['high_precision'])}; {path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
