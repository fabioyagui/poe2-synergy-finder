"""Chama `pob_oracle.lua` no LuaJIT do PoB (o PoB inteiro, sem janela): o que o ModParser devolve para uma linha e o
que `Classes/Item.lua` monta para um texto de item (weaponData, armourData, mods que sobram).

Uso como módulo: `ask(lines=[...], items=[{"text": ...}])`. Só leitura sobre o PoB instalado.
"""
from __future__ import annotations

import json
import os
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
FINDER = CALC.parent


def engine_config() -> dict:
    return json.loads((FINDER / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))


def ask(lines: list[str] | None = None, items: list[dict] | None = None, timeout: int = 1800, data: bool = False,
        ranges: list[dict] | None = None) -> dict:
    cfg = engine_config()
    src, runtime = Path(cfg["pob_src_path"]), Path(cfg["runtime_dll_path"])
    env = os.environ.copy()
    env["LUA_PATH"] = ";".join([str(runtime / "lua" / "?.lua"), str(runtime / "lua" / "?" / "init.lua"), env.get("LUA_PATH", ""), ";;"])
    env["LUA_CPATH"] = ";".join([str(runtime / "?.dll"), str(runtime / "lib" / "?.dll"), env.get("LUA_CPATH", ""), ";;"])
    with tempfile.TemporaryDirectory(prefix="pob-oracle-") as tmp:
        req, res = Path(tmp) / "pedido.json", Path(tmp) / "resposta.json"
        req.write_text(json.dumps({"lines": lines or [], "items": items or [], "data": data, **({"ranges": ranges} if ranges else {})}), encoding="utf-8")
        run = subprocess.run([cfg["luajit_path"], str(HERE / "pob_oracle.lua"), str(req), str(res)], cwd=str(src), env=env,
                             capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
                             stdin=subprocess.DEVNULL)
        if not res.exists():
            raise SystemExit(f"pob_oracle.lua falhou ({run.returncode}):\n{run.stderr[-3000:]}")
        return json.loads(res.read_text(encoding="utf-8"))


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(ask(lines=sys.argv[1:]), ensure_ascii=False, indent=1))
