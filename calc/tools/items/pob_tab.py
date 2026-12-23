"""Sonda de build real: o que o banco de modificadores do PoB tem para um nome de mod, com a build aberta do XML.

Uso: python calc/tools/items/pob_tab.py <xml ou nome em oracle/builds/reais> <Stat[,Stat...]> [--slot "Body Armour"]
       [--out Campo,Campo] [--cond] [--skills] [--actor enemy|minion] [--skill]
`--slot` consulta com `cfg.slotName`; `--skill` com o `skillCfg` da skill principal; `--cond` lista condições e
multiplicadores ligados; `--skills` lista as skills ativas que o PoB montou. Só leitura sobre o PoB instalado.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
FINDER = CALC.parent


def ask(xml: Path, stats: list[str], outputs: list[str] = (), slot: str | None = None, conditions: bool = False,
        skills: bool = False, actor: str = "player", skill: bool = False, timeout: int = 600) -> dict:
    cfg = json.loads((FINDER / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    src, runtime = Path(cfg["pob_src_path"]), Path(cfg["runtime_dll_path"])
    env = os.environ.copy()
    env["LUA_PATH"] = ";".join([str(runtime / "lua" / "?.lua"), str(runtime / "lua" / "?" / "init.lua"), env.get("LUA_PATH", ""), ";;"])
    env["LUA_CPATH"] = ";".join([str(runtime / "?.dll"), str(runtime / "lib" / "?.dll"), env.get("LUA_CPATH", ""), ";;"])
    with tempfile.TemporaryDirectory(prefix="pob-tab-") as tmp:
        req, res = Path(tmp) / "pedido.json", Path(tmp) / "resposta.json"
        req.write_text(json.dumps({"xml": str(xml), "stats": stats, "outputs": list(outputs), "slot": slot, "conditions": conditions,
                                   "skills": skills, "actor": actor, "skill": skill}), encoding="utf-8")
        run = subprocess.run([cfg["luajit_path"], str(HERE / "pob_tab.lua"), str(req), str(res)], cwd=str(src), env=env,
                             capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
                             stdin=subprocess.DEVNULL)
        if not res.exists():
            raise SystemExit(f"pob_tab.lua falhou ({run.returncode}):\n{run.stderr[-3000:]}")
        return json.loads(res.read_text(encoding="utf-8"))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    opt = {}
    for key in ("--slot", "--out", "--actor"):
        if key in args:
            i = args.index(key)
            opt[key] = args[i + 1]
            del args[i:i + 2]
    flags = {a for a in args if a.startswith("--")}
    args = [a for a in args if not a.startswith("--")]
    xml = Path(args[0])
    if not xml.exists():
        xml = CALC / "oracle" / "builds" / "reais" / (args[0] + ".xml")
    out = ask(xml.resolve(), args[1].split(",") if len(args) > 1 else [], (opt.get("--out") or "").split(",") if opt.get("--out") else [],
              opt.get("--slot"), "--cond" in flags, "--skills" in flags, opt.get("--actor", "player"), "--skill" in flags)
    for name, rows in (out.get("stats") or {}).items():
        print(f"## {name}")
        for r in rows:
            print(f"  {r['kind']:8} {r['value']!s:>10}  {r['source']}  {'; '.join(r['tags'])}"
                  + (f"  flags={r['flags']}" if r.get("flags") else "") + (f"  kw={r['keywordFlags']}" if r.get("keywordFlags") else ""))
    for k, v in (out.get("outputs") or {}).items():
        print(f"{k} = {v}")
    if "conditions" in out:
        print("condições:", ", ".join(out["conditions"]))
        print("multiplicadores:", json.dumps(out.get("multipliers"), ensure_ascii=False))
    for s in out.get("skills", []):
        print("skill:", s)


if __name__ == "__main__":
    main()
