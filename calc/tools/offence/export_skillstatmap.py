"""Gera calc/gamedata/<versão>/skillstatmap.json a partir do PoB instalado (parte Ataque).

Uso: python calc/tools/offence/export_skillstatmap.py [--pob <pasta src do PoB>] [--versao 1.0]
Fontes:
  Data/SkillStatMap.lua   -> `stats`: stat de skill -> {"mods": [PobMod], "div"?, "mult"?, "extra"?} (mesmo formato
                             do `stat_map` de skills.json; `extra` guarda `skillFlag`, `value`, `base`...)
  Data/Bosses.lua         -> `boss_stats` (data.bossStats: médias de armadura e evasão dos chefes, em %)
  Modules/ConfigOptions.lua -> `config`: o que cada opção da aba Configuration aplica (ver `config_options`)
  Modules/Data.lua        -> `weapon_types` (data.weaponTypeInfo) e `unarmed` (data.unarmedWeaponData, por id de classe),
                             lidos por regex do texto (são tabelas literais dentro de código, não arquivos de dados).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
import pob_dump as pd  # noqa: E402
from export_skills import stat_map  # noqa: E402


def lua_fields(body: str) -> dict:
    out = {}
    for key, value in re.findall(r'(\w+)\s*=\s*("[^"]*"|true|false|[-\d.]+|data\.characterConstants\["[^"]+"\]\s*/\s*100)', body):
        if value.startswith('"'):
            out[key] = value[1:-1]
        elif value in ("true", "false"):
            out[key] = value == "true"
        elif value.startswith("data."):
            out[key] = {"character_constant": re.search(r'\["([^"]+)"\]', value).group(1), "div": 100}
        else:
            out[key] = float(value)
    return out


def _opaque(v) -> bool:
    if isinstance(v, dict):
        return v.get("__opaque") is True or any(_opaque(x) for x in v.values())
    if isinstance(v, list):
        return any(_opaque(x) for x in v)
    return False


def config_options(src: Path) -> tuple[dict, dict]:
    """Modules/ConfigOptions.lua -> {var: opção}: o que cada opção da aba Configuration põe no jogador e no inimigo.

    `tools/offence/configdump.lua` executa o `apply` de cada opção com um ModList que só anota. Opção `check`: os
    mods valem com a opção ligada. Opção `list`: `values[valor]`. Opção numérica: o `apply` roda com 1, 2, 3 e
    1 000 000, e cada mod numérico vira `value = min(b + a × valor, cap)`; flag que só existe em parte dos valores
    vira `only` (só naquele valor) ou `from` (a partir dele). O que não cabe nisso, ou lê algo de fora da opção
    (`data`, a build), sai com `opaque: true`: o motor não aplica e avisa.
    """
    import os
    import subprocess
    import tempfile
    lua = pd.engine_config()["luajit_path"]
    fd, tmp = tempfile.mkstemp(prefix="pob-config-", suffix=".json")
    os.close(fd)
    try:
        run = subprocess.run([lua, str(Path(__file__).with_name("configdump.lua")), tmp], cwd=str(src),
                             capture_output=True, text=True, encoding="utf-8", errors="replace")
        if run.returncode != 0:
            raise SystemExit(f"configdump.lua falhou ({run.returncode}):\n{run.stderr or run.stdout}")
        raw = json.loads(Path(tmp).read_text(encoding="utf-8"))
    finally:
        os.unlink(tmp)
    flags = pd.Flags(raw["flags"])

    def shape(m: dict) -> dict:
        if m.get("opaque") or _opaque(m):
            return {"target": m.get("target", "player"), "name": str(m.get("name")) if not _opaque(m.get("name")) else "?", "opaque": True}
        out = {"target": m["target"], "name": m["name"], "kind": m["type"]}
        if "value" in m:
            out["value"] = m["value"]
        try:
            f, k = flags.names("ModFlag", m.get("flags", 0)), flags.names("KeywordFlag", m.get("keywordFlags", 0))
        except ValueError:
            return {"target": m["target"], "name": m["name"], "opaque": True}
        if f:
            out["flags"] = f
        if k:
            out["keyword_flags"] = k
        if m.get("tags"):
            out["tags"] = m["tags"]
        return out

    def key(m: dict):
        return json.dumps({k: v for k, v in m.items() if k != "value"}, sort_keys=True)

    options, counts = {}, {"options": 0, "mods": 0, "opaque": 0}
    for opt in raw["options"]:
        rec = {"type": opt["type"]}
        for k_in, k_out in (("defaultState", "default"), ("defaultPlaceholderState", "placeholder")):
            if opt.get(k_in) is not None:
                rec[k_out] = opt[k_in]
        runs = [{"val": r["val"], "mods": [shape(m) for m in r.get("mods", [])], "err": r.get("err")} for r in opt["runs"]]
        if opt["type"] == "check":
            rec["mods"] = runs[0]["mods"] if runs else []
            if runs and runs[0]["err"]:
                rec["mods"].append({"target": "player", "name": "?", "opaque": True})
        elif opt["type"] == "list":
            rec["values"] = {str(r["val"]): r["mods"] + ([{"target": "player", "name": "?", "opaque": True}] if r["err"] else [])
                             for r in runs}
        else:
            # Numérica: junta os mods das quatro amostras pela identidade (tudo menos o valor).
            by: dict[str, dict] = {}
            order: list[str] = []
            for i, r in enumerate(runs):
                seen: dict[str, int] = {}
                for m in r["mods"]:
                    k = key(m) + "#" + str(seen.setdefault(key(m), 0))
                    seen[key(m)] += 1
                    if k not in by:
                        by[k] = {"mod": m, "vals": [None] * len(runs)}
                        order.append(k)
                    by[k]["vals"][i] = m.get("value", True) if not m.get("opaque") else "opaque"
            mods = []
            for k in order:
                m, vals = dict(by[k]["mod"]), by[k]["vals"]
                m.pop("value", None)
                if m.get("opaque") or "opaque" in vals or any(r["err"] for r in runs):
                    mods.append({"target": m["target"], "name": m["name"], "opaque": True})
                    continue
                present = [v is not None and v is not False for v in vals]
                nums = [v for v in vals if isinstance(v, (int, float)) and not isinstance(v, bool)]
                if len(nums) == 4:
                    a = vals[1] - vals[0]
                    b = vals[0] - a
                    if abs((vals[2] - vals[1]) - a) > 1e-9:
                        # Teto abaixo de 3: só serve se as amostras 2 e 3 já estão no teto.
                        if vals[2] == vals[3] and vals[1] <= vals[2]:
                            m.update({"a": a, "b": b, "cap": vals[3]})
                        else:
                            mods.append({"target": m["target"], "name": m["name"], "opaque": True})
                            continue
                    else:
                        m.update({"a": a, "b": b})
                        if a > 0 and vals[3] < b + a * 1000000 - 1e-6:
                            m["cap"] = vals[3]
                        elif a < 0 and vals[3] > b + a * 1000000 + 1e-6:
                            m["floor"] = vals[3]
                elif all(v is True or v is None or v is False for v in vals) and present[0] and all(present):
                    m["value"] = True
                elif present == [True, False, False, False]:
                    m.update({"value": True, "only": 1})
                elif present == [False, True, True, True]:
                    m.update({"value": True, "from": 2})
                elif len({json.dumps(v, sort_keys=True) for v in vals}) == 1 and vals[0] is not None:
                    m["value"] = vals[0]      # o mesmo valor (número ou tabela) em qualquer amostra
                else:
                    mods.append({"target": m["target"], "name": m["name"], "opaque": True})
                    continue
                mods.append(m)
            rec["mods"] = mods
        every = rec.get("mods", []) + [m for v in rec.get("values", {}).values() for m in v]
        counts["options"] += 1
        counts["mods"] += len(every)
        counts["opaque"] += sum(1 for m in every if m.get("opaque"))
        options[opt["var"]] = rec
    expected = pd.count_in_source(src / "Modules" / "ConfigOptions.lua", r'\{ var = "([^"]+)"[^\n]*apply = function')
    counts["options_in_source"] = expected
    return options, counts


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pob")
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    src = pd.pob_src(args.pob)
    raw = pd.dump(src, "skills")
    flags = pd.Flags(raw["flags"])
    # Alguns mods do arquivo trazem uma tag no lugar de `flags`/`keywordFlags` (erro de digitação no PoB): a tag fica
    # em `extra.bad_flags` e o motor trata o mod como não modelado.
    bad = 0
    for entry in raw["skillStatMap"].values():
        for m in (entry.values() if isinstance(entry, dict) else entry):
            if isinstance(m, dict) and "name" in m:
                for key in ("flags", "keywordFlags"):
                    if isinstance(m.get(key), dict):
                        m.setdefault("bad_flags", []).append(m.pop(key))
                        bad += 1
    stats = stat_map(raw["skillStatMap"], flags)
    expected = pd.count_in_source(src / "Data" / "SkillStatMap.lua", r'^\["[^"]+"\]\s*=\s*\{')
    # A mesma chave aparece mais de uma vez no arquivo (vale a última, como no Lua): só avisa a diferença.
    if abs(len(stats) - expected) > 5:  # chave repetida ou em linha com outro recuo: só uma conferência grossa
        raise SystemExit(f"SkillStatMap: {len(stats)} chaves lidas, {expected} no texto")

    text = (src / "Modules" / "Data.lua").read_text(encoding="utf-8")
    block = re.search(r"data\.weaponTypeInfo = \{(.*?)\n\}", text, re.S).group(1)
    weapon_types = {name: lua_fields(body) for name, body in re.findall(r'\["([^"]+)"\]\s*=\s*\{([^}]*)\}', block)}
    block = re.search(r"data\.unarmedWeaponData = \{(.*?)\n\}", text, re.S).group(1)
    consts = json.loads((TOOLS.parent / "gamedata" / args.versao / "character.json").read_text(encoding="utf-8"))["constants"]
    unarmed = {}
    for class_id, body in re.findall(r"\[(\d+)\]\s*=\s*\{([^}]*)\}", block):
        row = lua_fields(body)
        for k, v in list(row.items()):
            if isinstance(v, dict):
                if v["character_constant"] not in consts:
                    raise SystemExit(f"character.json sem {v['character_constant']}")
                row[k] = consts[v["character_constant"]] / v["div"]
        unarmed[class_id] = row
    if not weapon_types or not unarmed:
        raise SystemExit("Modules/Data.lua mudou: weaponTypeInfo/unarmedWeaponData não lidos")

    # data.bossStats (Modules/Data.lua): média dos multiplicadores de Data/Bosses.lua, para a armadura e a evasão
    # que o PoB sugere nos presets Pinnacle e Uber da config.
    bosses = re.findall(r'bosses\["[^"]+"\]\s*=\s*\{([^}]*)\}', (src / "Data" / "Bosses.lua").read_text(encoding="utf-8"))
    rows = [lua_fields(body) for body in bosses]
    ubers = [r for r in rows if r.get("isUber")]
    if not rows or not ubers:
        raise SystemExit("Data/Bosses.lua mudou: nenhum chefe lido")
    boss_stats = {
        "PinnacleArmourMean": 100 + sum(r["armourMult"] for r in rows) / len(rows),
        "PinnacleEvasionMean": 100 + sum(r["evasionMult"] for r in rows) / len(rows),
        "UberArmourMean": 100 + sum(r["armourMult"] for r in ubers) / len(ubers),
        "UberEvasionMean": 100 + sum(r["evasionMult"] for r in ubers) / len(ubers),
    }

    config, config_counts = config_options(src)
    if not config:
        raise SystemExit("Modules/ConfigOptions.lua mudou: nenhuma opção lida")

    out = TOOLS.parent / "gamedata" / args.versao / "skillstatmap.json"
    head = {"source": {"pob_version": pd.pob_version(src), "files": ["Data/SkillStatMap.lua", "Modules/Data.lua", "Data/Bosses.lua", "Modules/ConfigOptions.lua"]},
            "counts": {"stats": len(stats), "stats_in_source": expected, "weapon_types": len(weapon_types), "unarmed": len(unarmed), "bad_flags": bad,
                       "config": config_counts}}
    pd.write(out, head, {"stats": stats, "weapon_types": weapon_types, "unarmed": unarmed, "boss_stats": boss_stats,
                    "config": config})
    print(f"{out}: {len(stats)} stats ({expected} no texto), {len(weapon_types)} tipos de arma, {len(unarmed)} classes desarmadas")


if __name__ == "__main__":
    main()
