"""Raio das joias da árvore: grava em gamedata/<versão>/itemmap.json o campo `jewel_radius`.

Uso: python calc/tools/items/build_jewel_radius.py [--versao 1.0]      (o `build_itemmap.py` chama `collect`)

Roda `dump_jewel_radius.lua` no PoB sem janela: a tabela `data.jewelRadius` (Modules/Data.lua) e, por socket de
joia, o que `Classes/PassiveTree.lua` pré-calcula em `socket.nodesInRadius` (aqui como nó + distância ao quadrado;
o motor refaz o teste `innerSquared <= dist² <= outerSquared`). Nada é calculado em Python: posições e raios são os
do PoB. Nós `OnlyImage` (sem efeito, não alocáveis) ficam de fora; para os outros o tipo do PoB tem de bater com o
`kind` de passives.json (o script para se não bater).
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

KIND = {"Normal": "small", "Normal:attribute": "attribute", "Notable": "notable", "Keystone": "keystone", "Socket": "socket"}


def collect(versao: str = "1.0") -> dict:
    cfg = json.loads((FINDER / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
    src, runtime = Path(cfg["pob_src_path"]), Path(cfg["runtime_dll_path"])
    env = os.environ.copy()
    env["LUA_PATH"] = ";".join([str(runtime / "lua" / "?.lua"), str(runtime / "lua" / "?" / "init.lua"), env.get("LUA_PATH", ""), ";;"])
    env["LUA_CPATH"] = ";".join([str(runtime / "?.dll"), str(runtime / "lib" / "?.dll"), env.get("LUA_CPATH", ""), ";;"])
    with tempfile.TemporaryDirectory(prefix="pob-raio-") as tmp:
        res = Path(tmp) / "resposta.json"
        run = subprocess.run([cfg["luajit_path"], str(HERE / "dump_jewel_radius.lua"), versao.replace(".", "_"), str(res)], cwd=str(src),
                             env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", stdin=subprocess.DEVNULL)
        if not res.exists():
            raise SystemExit(f"dump_jewel_radius.lua falhou ({run.returncode}):\n{run.stderr[-3000:]}")
        raw = json.loads(res.read_text(encoding="utf-8"))
    passives = {p["id"]: p for p in json.loads((CALC / "gamedata" / versao / "passives.json").read_text(encoding="utf-8"))}
    types = {int(k): v for k, v in raw["node_types"].items()}
    wrong = []
    for nid, t in types.items():
        if t == "OnlyImage":
            continue
        kind = (passives.get(nid) or {}).get("kind")
        if KIND.get(t) != kind:
            wrong.append((nid, t, kind))
    if wrong:
        raise SystemExit(f"tipo do nó no PoB e `kind` de passives.json não batem: {wrong[:10]}")
    sockets = {sid: [[n, d] for n, d in rows if types[n] != "OnlyImage"] for sid, rows in raw["sockets"].items()}
    return {
        "source": f"{src.parent.name}: Modules/Data.lua (data.jewelRadius) e Classes/PassiveTree.lua (socket.nodesInRadius), árvore {raw['tree_version']}",
        "radii": [{"label": r["label"], "inner_squared": r["inner_squared"], "outer_squared": r["outer_squared"]} for r in raw["radii"]],
        "upgrades": raw["upgrades"],
        "sockets": sockets,
        "sinister": raw["sinister"],
    }


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    path = CALC / "gamedata" / args.versao / "itemmap.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["jewel_radius"] = collect(args.versao)
    data.setdefault("source", {})["jewel_radius"] = data["jewel_radius"].pop("source")
    path.write_text(json.dumps(data, ensure_ascii=False, indent=None, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    r = data["jewel_radius"]
    print(f"{path.relative_to(CALC)}: jewel_radius com {len(r['radii'])} raios, {len(r['sockets'])} sockets, {sum(len(v) for v in r['sockets'].values())} pares socket-nó")


if __name__ == "__main__":
    main()
