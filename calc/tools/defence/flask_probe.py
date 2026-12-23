"""Números de frasco no PoB: o bloco "Effective flask stats" do tooltip (Classes/ItemsTab.lua) e campos da saída.

O PoB não tem campo de saída para a recuperação por uso, a duração e as cargas de um frasco: mostra no tooltip.
`tooltip_fields(linhas, "Flask1")` vira o texto nos campos `Flask<N>:<campo>` do motor (calc-defence/src/flasks.rs).
Os inteiros do tooltip são truncados (`%d`): o motor escreve o valor sem truncar.

Uso: python calc/tools/defence/flask_probe.py <xml> [Campo,Campo...]
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
FINDER = CALC.parent

NUM = r"([+-]?\d+(?:\.\d+)?)"


def ask(xml: Path, outputs: list[str] = (), timeout: int = 600) -> dict:
    cfg = json.loads((FINDER / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    src, runtime = Path(cfg["pob_src_path"]), Path(cfg["runtime_dll_path"])
    env = os.environ.copy()
    env["LUA_PATH"] = ";".join([str(runtime / "lua" / "?.lua"), str(runtime / "lua" / "?" / "init.lua"), env.get("LUA_PATH", ""), ";;"])
    env["LUA_CPATH"] = ";".join([str(runtime / "?.dll"), str(runtime / "lib" / "?.dll"), env.get("LUA_CPATH", ""), ";;"])
    with tempfile.TemporaryDirectory(prefix="pob-frasco-") as tmp:
        req, res = Path(tmp) / "pedido.json", Path(tmp) / "resposta.json"
        req.write_text(json.dumps({"xml": str(xml), "outputs": list(outputs)}), encoding="utf-8")
        run = subprocess.run([cfg["luajit_path"], str(HERE / "flask_probe.lua"), str(req), str(res)], cwd=str(src), env=env,
                             capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
                             stdin=subprocess.DEVNULL)
        if not res.exists():
            raise SystemExit(f"flask_probe.lua falhou ({run.returncode}):\n{run.stderr[-3000:]}")
        return json.loads(res.read_text(encoding="utf-8"))


def tooltip_fields(lines: list[str], key: str) -> dict[str, float]:
    """Linhas do tooltip -> campos do motor. Só o que o PoB imprimiu (ele omite o que é igual à base do frasco)."""
    out: dict[str, float] = {}
    put = lambda name, v: out.__setitem__(f"{key}:{name}", float(v))
    for line in lines:
        for kind in ("Life", "Mana", "Energy Shield"):
            k = kind.replace(" ", "")
            if not line.startswith(f"{kind} recovered:"):
                continue
            m = re.match(rf"{kind} recovered: {NUM} \({NUM} instantly, plus {NUM} over {NUM}s, and an additional {NUM} over subsequent {NUM}s\)", line)
            if m:
                put(f"{k}Recovered", m[1]); put(f"{k}Instant", m[2]); put(f"{k}Gradual", m[3]); put(f"{k}Duration", m[4]); put(f"{k}Additional", m[5])
                continue
            m = re.match(rf"{kind} recovered: {NUM} \({NUM} instantly, and an additional {NUM} over {NUM}s\)", line)
            if m:
                put(f"{k}Recovered", m[1]); put(f"{k}Instant", m[2]); put(f"{k}Additional", m[3])
                continue
            m = re.match(rf"{kind} recovered: {NUM} \({NUM} over {NUM}s, and an additional {NUM} over subsequent {NUM}s\)", line)
            if m:
                put(f"{k}Recovered", m[1]); put(f"{k}Gradual", m[2]); put(f"{k}Duration", m[3]); put(f"{k}Additional", m[4])
                continue
            m = re.match(rf"{kind} recovered: {NUM} \({NUM} instantly, plus {NUM} over {NUM}s\)", line)
            if m:
                put(f"{k}Recovered", m[1]); put(f"{k}Instant", m[2]); put(f"{k}Gradual", m[3]); put(f"{k}Duration", m[4])
                continue
            m = re.match(rf"{kind} recovered: {NUM} instantly", line)
            if m:
                put(f"{k}Instant", m[1])
                continue
            m = re.match(rf"{kind} recovered: {NUM} over {NUM}s", line)
            if m:
                # Frasco de Mana com "also recovered as Life": a linha de Life é o gradual pela taxa de Life.
                put(f"{k}Gradual", m[1]); put(f"{k}Duration", m[2])
        m = re.match(rf"Flask effect modifier: {NUM}%", line)
        if m:
            put("EffectMod", m[1])
        m = re.match(rf"Charges used: {NUM} of {NUM} \({NUM} uses\)", line)
        if m:
            put("ChargesUsed", m[1]); put("ChargesMax", m[2]); put("Uses", m[3])
        m = re.match(rf"Charge gain modifier: {NUM}%", line)
        if m:
            put("ChargeGainMod", m[1])
        m = re.match(rf"Charges generated: {NUM} per second", line)
        if m:
            put("ChargesGenerated", m[1])
        m = re.match(rf"Chance to not consume charges: {NUM}%", line)
        if m:
            put("ChanceNotConsumeCharges", m[1])
        m = re.match(rf"Flask uptime: {NUM}% average, {NUM}% minimum", line)
        if m:
            put("UptimeAvg", m[1]); put("UptimeMin", m[2])
        if line.startswith("Flask uptime: 100%"):
            put("UptimeAvg", 100); put("UptimeMin", 100)
    return out


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    got = ask(Path(sys.argv[1]).resolve(), sys.argv[2].split(",") if len(sys.argv) > 2 else [])
    print(json.dumps(got, ensure_ascii=False, indent=1))
    for slot, flask in got["flasks"].items():
        print(slot, tooltip_fields(flask["lines"], slot.replace(" ", "")))
