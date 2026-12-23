"""Gera gamedata/<versão>/statmap_defesa2.json: linhas da árvore que o PoB lê com tags por slot e que o statmap.json
da parte Statmap deixa de fora ("80% increased Armour from Equipped Body Armour", "Body Armour grants ...").

Uso: python calc/tools/items/build_statmap_defesa2.py [--versao 1.0]

Mesmo formato do statmap.json, carregado junto (`GameData::load` junta os `statmap_*.json`; chave que o statmap.json
já tem não é trocada: se a parte Statmap passar a traduzir estas linhas, a dela vale). As tags viram condição como
em `tools/items/build_itemmap.py` (`slot_tag`; CONTRATO.md, "Defesa 2"):
- `SlotName` -> `{"flag": "SlotName:<slot>"}`, ligada por `primary-defences` durante a conta de cada peça;
- `ItemCondition` com `rarityCond` -> `{"flag": "<Raridade>ItemIn<slot>"}`, ligada pelos itens;
- `PercentStat` num limiar de stun ou de ailment -> `Base` em `PercentStat:<limiar>:<saída>` (ver `percent_stat`).
Fonte: `Data/ModCache.lua` do PoB (lido por `tools/statmap/dump_modcache.lua`) e `passives.json`. Só entra a linha
de um stat só, cujos mods cabem todos; o resto fica no relatório (`tools/items/report_statmap_defesa2.json`).
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
STATMAP_TOOLS = CALC / "tools" / "statmap"
sys.path.insert(0, str(STATMAP_TOOLS))
sys.path.insert(0, str(HERE))
from build_statmap import Converter, NoFit, close, engine_config  # noqa: E402
from build_itemmap import slot_tag  # noqa: E402

MINE = ("SlotName", "ItemCondition", "PercentStat")
# Limiar "igual a N% de <saída>": tag `PercentStat` do PoB (`Classes/ModStore.lua`, EvalMod: o valor é
# ceil(valor × saída × percent / 100), mod a mod). Vira `Base` em `PercentStat:<limiar>:<saída>` com valor = percent,
# que `calc-defence` (`db::percent_stat`) soma do mesmo jeito. Só os limiares e as saídas abaixo, que ele lê.
PERCENT_TARGETS = ("StunThreshold", "AilmentThreshold")
PERCENT_SOURCES = ("EnergyShield", "Life", "Mana", "Armour", "Evasion",
                   "ArmourOnHelmet", "ArmourOnGloves", "ArmourOnBoots", "ArmourOnBody Armour")


def percent_stat(mod: dict) -> dict:
    tags = mod.get("_tags") or []
    mine = [t for t in tags if isinstance(t, dict) and t.get("type") == "PercentStat"]
    if not mine:
        return mod
    tag = mine[0]
    if (len(mine) != 1 or set(tag) != {"type", "stat", "percent"} or tag["stat"] not in PERCENT_SOURCES
            or mod.get("name") not in PERCENT_TARGETS or mod.get("type") != "BASE" or mod.get("value") != 1):
        raise NoFit("PercentStat fora dos limiares e saídas que calc-defence lê")
    return dict(mod, name=f"PercentStat:{mod['name']}:{tag['stat']}", value=tag["percent"], _tags=[t for t in tags if t is not tag])


def entries_of(conv: Converter, mods: list[dict]) -> list[dict] | None:
    """Entradas da linha, ou None quando nenhum mod dela tem tag por slot (não é desta origem)."""
    out, mine = [], False
    for mod in mods:
        if not isinstance(mod, dict):
            raise NoFit("mod de forma inesperada")
        tags = mod.get("_tags") or []
        if any(isinstance(t, dict) and t.get("type") in MINE for t in tags):
            mine = True
            mod = percent_stat(dict(mod, _tags=[slot_tag(t) for t in tags]))
        out.append(conv.convert(mod))
    return out if mine else None


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    data = CALC / "gamedata" / args.versao
    pob = Path(engine_config()["pob_src_path"])
    passives = json.loads((data / "passives.json").read_text(encoding="utf-8"))
    taken = set(json.loads((data / "statmap.json").read_text(encoding="utf-8")))
    dump = subprocess.run([engine_config()["luajit_path"], str(STATMAP_TOOLS / "dump_modcache.lua"), str(pob).replace("\\", "/")],
                          capture_output=True, check=True)
    cache = json.loads(dump.stdout.decode("utf-8"))
    conv = Converter((pob / "Data" / "Global.lua").read_text(encoding="utf-8"))
    report: dict = {"entraram": {}, "fora": {}}

    by_key: dict[str, list[tuple[float, list[dict], str]]] = collections.defaultdict(list)
    for node in passives:
        for lines in [node.get("stats", [])] + list(node.get("options", {}).values()):
            for i, line in enumerate(lines):
                text, stat_id = line.get("text", ""), line.get("id", "")
                if not text:
                    continue
                entry = cache.get(text)
                if not entry or entry[0] is None or entry[1]:
                    continue
                try:
                    entries = entries_of(conv, entry[0])
                except NoFit as why:
                    if any(t in json.dumps(entry[0]) for t in MINE):
                        report["fora"][text] = str(why)
                    continue
                if entries is None:
                    continue
                # Linha com mais de um número pode ser de vários stats (os seguintes vêm sem texto, como os stats
                # órfãos): só a de um número (ou nenhum) tem dono certo.
                grouped = stat_id and len(re.findall(r"\d+(?:\.\d+)?", text)) > 1
                if grouped:
                    report["fora"][text] = "linha de vários stats: não dá para dizer qual stat alimenta qual mod"
                    continue
                key = stat_id or "texto:" + " ".join(text.split()).lower()
                by_key[key].append((float(line.get("value", 0)) if stat_id else 1.0, entries, text))
    out = {}
    for key, samples in sorted(by_key.items()):
        if key in taken:
            continue
        templates = []
        for value, entries, _ in samples:
            if value == 0:
                templates = []
                break
            templates.append([dict({k: v for k, v in e.items() if k != "value"},
                                   mult=1.0 if e["kind"] == "flag" else e["value"] / value) for e in entries])
        first = templates[0] if templates else None
        consistent = first is not None and all(
            len(t) == len(first) and all({k: v for k, v in a.items() if k != "mult"} == {k: v for k, v in b.items() if k != "mult"}
                                         and close(a["mult"], b["mult"]) for a, b in zip(t, first)) for t in templates)
        if not consistent:
            report["fora"][samples[0][2]] = "o valor do mod não acompanha o valor do stat em todos os nós"
            continue
        out[key] = [dict(e, origem="slot") for e in first]
        report["entraram"][key] = samples[0][2]

    (data / "statmap_defesa2.json").write_text(json.dumps(out, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    report["fonte"] = {"pob": pob.parent.name, "arquivos": ["Data/ModCache.lua", f"gamedata/{args.versao}/passives.json"]}
    (HERE / "report_statmap_defesa2.json").write_text(json.dumps(report, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    print(f"statmap_defesa2.json: {len(out)} chaves; {len(report['fora'])} de fora (tools/items/report_statmap_defesa2.json)")
    for k, v in report["entraram"].items():
        print("  +", k, "<-", v)
    for k, v in report["fora"].items():
        print("  -", k, ":", v)


if __name__ == "__main__":
    main()
