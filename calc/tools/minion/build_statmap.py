"""Gera gamedata/<versão>/statmap_minion.json: as linhas de minion que o statmap.json da parte Statmap deixa de fora.

Uso: python calc/tools/minion/build_statmap.py [--versao 1.0]

O arquivo tem o mesmo formato do statmap.json e é carregado junto (`GameData::load` junta os `statmap_*.json`;
chave que já existe no statmap.json não é trocada). Quatro origens, nada digitado fora de `manual.json`:

0. `aliados`: linhas da árvore "Allies in your Presence ..." (`ExtraAura` LIST com `onlyAllies` no PoB): não valem para
   o jogador e o PoB as põe no minion (`Modules/CalcPerform.lua`, "Check for extra auras"). Mesma regra das linhas de
   item em `tools/items/build_itemmap.py` (`ally_aura`).
1. `companheiro`: linhas da árvore que o PoB lê como `MinionModifier` com a tag `SkillType` no mod de fora
   ("Companions deal 12% increased Damage": só vale para o minion de uma skill do tipo Companion). A tag de fora
   vira a condição `{"flag": "SummonSkillType:<tipo>"}`, que `calc-minion` liga no ator do minion para cada tipo da
   skill que o invocou. Fonte: `Data/ModCache.lua` do PoB, lido por `tools/statmap/dump_modcache.lua`.
2. `skill`: stats de skill que o `Data/SkillStatMap.lua` do PoB traduz só em `MinionModifier` sem tag de fora
   (qualidade de "Skeletal Warrior": `active_skill_minion_life_+%_final`) ou no limite de um minion
   (`base_number_of_raging_spirits_allowed` -> `ActiveRagingSpiritLimit`). Fonte: `gamedata/<versão>/skillstatmap.json`
   (parte Ataque, `tools/offence/export_skillstatmap.py`).
3. `manual`: `tools/minion/manual.json`, com a fonte de cada entrada escrita nela.
"""
from __future__ import annotations

import argparse
import collections
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
STATMAP_TOOLS = CALC / "tools" / "statmap"
sys.path.insert(0, str(STATMAP_TOOLS))
from build_statmap import Converter, NoFit, close, engine_config  # noqa: E402

KINDS = {"BASE": "base", "INC": "inc", "MORE": "more", "OVERRIDE": "override", "FLAG": "flag"}


def summon_condition(conv: Converter, tag: dict) -> dict:
    """Tag `SkillType` do mod de fora -> condição ligada no minion por quem o invoca."""
    if tag.get("type") != "SkillType" or tag.get("neg") or tag.get("skillTypeList") or tag.get("skillType") not in conv.skill_types:
        raise NoFit("MinionModifier com tag de fora que não é um SkillType simples")
    return {"flag": "SummonSkillType:" + conv.skill_types[tag["skillType"]]}


OWNER = "Owner:"


def inner_mod(conv: Converter, inner: dict) -> dict:
    """Mod de dentro de um MinionModifier. Tag `Multiplier` com `actor = "player"` (ModParser.lua: "per Idol in your
    Equipment", "every rage also grants") conta no dono: vira `per` sobre `Owner:Multiplier:<var>`, que o módulo
    `minion-ready` copia da saída do dono para o minion. `PercentStat` é do próprio minion (`Scale::percent_of`)."""
    tags, owner = [], None
    for tag in inner.get("_tags") or []:
        if tag.get("type") == "Multiplier" and tag.get("actor") == "player":
            if owner or set(tag) - {"type", "actor", "var", "div", "limit"}:
                raise NoFit("tag Multiplier do dono de forma inesperada")
            owner = tag
            tags.append({k: v for k, v in tag.items() if k != "actor"})
        else:
            tags.append(tag)
    out = conv.convert(dict(inner, _tags=tags))
    if owner:
        out["per"]["stat"] = OWNER + out["per"]["stat"]
    return out


def ally_mod(conv: Converter, mod: dict) -> dict:
    """"Allies in your Presence ...": o mod de dentro, dado aos minions. Com condição em quem dá, ou que também valha
    para o jogador ("You and Allies ..."), não cabe aqui."""
    value = mod.get("value")
    if (mod.get("type") != "LIST" or mod.get("_tags") or mod.get("flags") or mod.get("keywordFlags") or not isinstance(value, dict)
            or value.get("onlyAllies") is not True or set(value) != {"mod", "onlyAllies"} or value["mod"].get("type") == "LIST"):
        raise NoFit("ExtraAura que não é só de aliados, sem condição")
    inner = conv.convert(value["mod"])
    inner["target"] = "minion"
    return inner


def companion_entries(conv: Converter, mods: list[dict]) -> list[dict] | None:
    """Entradas da linha, ou None quando ela não é desta origem: MinionModifier com tag de fora, com contador do dono
    ou com `PercentStat` (as duas últimas o conversor do statmap geral recusa)."""
    out, mine = [], False
    for mod in mods:
        tags = mod.get("_tags") or []
        if mod.get("name") == "MinionModifier" and mod.get("type") == "LIST" and isinstance(mod.get("value"), dict) and "mod" in mod["value"]:
            if len(tags) > 1 or mod.get("flags") or mod.get("keywordFlags") or set(mod["value"]) != {"mod"}:
                raise NoFit("MinionModifier com mais de uma condição em quem dá")
            if mod["value"]["mod"].get("type") == "LIST":
                raise NoFit(f"MinionModifier com tipo LIST ({mod['value']['mod'].get('name')})")
            inner = inner_mod(conv, mod["value"]["mod"])
            special = bool(tags) or "scale" in inner or str((inner.get("per") or {}).get("stat", "")).startswith(OWNER)
            if tags:
                inner["when"] = [summon_condition(conv, tags[0])] + inner.get("when", [])
            inner["target"] = "minion"
            out.append(inner)
            mine = mine or special
        elif mod.get("name") == "ExtraAura":
            inner = ally_mod(conv, mod)
            out.append(inner)
            mine = True
        else:
            out.append(conv.convert(mod))
    return out if mine else None


def from_tree(passives: list[dict], taken: set[str], cache: dict, conv: Converter, report: dict) -> dict:
    by_id: dict[str, list[tuple[float, list[dict], str]]] = collections.defaultdict(list)
    for node in passives:
        lines = list(node.get("stats", [])) + [l for opt in node.get("options", {}).values() for l in opt]
        for line in lines:
            text, stat_id = line.get("text", ""), line.get("id", "")
            if not text or not stat_id or stat_id in taken:
                continue
            entry = cache.get(text)
            if not entry or entry[0] is None or entry[1]:
                continue
            try:
                entries = companion_entries(conv, entry[0])
            except NoFit as why:
                if "MinionModifier" in json.dumps(entry[0]) or "ExtraAura" in json.dumps(entry[0]):
                    report["fora"][text] = str(why)
                continue
            if entries is not None:
                by_id[stat_id].append((float(line.get("value", 0)), entries, text))
    out = {}
    for stat_id, samples in sorted(by_id.items()):
        templates = []
        for value, entries, text in samples:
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
        origin = "aliados" if samples[0][2].startswith("Allies in your Presence") else "companheiro"
        for e in first:
            # Em `percent_of` o motor arredonda para cima: a fração fica toda no percentual, sem dízima no `mult`.
            pct = (e.get("scale") or {}).get("percent_of")
            if pct and e["mult"] != 1.0:
                e["scale"] = {**e["scale"], "percent_of": {**pct, "percent": round(pct["percent"] * e["mult"], 9)}}
                e["mult"] = 1.0
        out[stat_id] = [dict(e, origem=origin) for e in first]
        report[origin][stat_id] = samples[0][2]
    return out


def from_skills(skillstatmap: dict, limits: set[str], taken: set[str], report: dict) -> dict:
    out = {}
    for stat_id, entry in sorted(skillstatmap.get("stats", {}).items()):
        if stat_id in taken:
            continue
        scale = float(entry.get("mult") or 1.0) / float(entry.get("div") or 1.0)
        entries, mine = [], False
        for mod in entry.get("mods", []):
            target = "own"
            if mod.get("name") == "MinionModifier" and mod.get("kind") == "LIST":
                inner = (mod.get("value") or {}).get("mod")
                if not isinstance(inner, dict) or mod.get("tags") or mod.get("flags") or mod.get("keyword_flags"):
                    entries = None
                    break
                mod, target, mine = inner, "minion", True
            elif mod.get("name") in limits and mod.get("kind") == "BASE":
                mine = True
            else:
                entries = None
                break
            kind = KINDS.get(mod.get("kind"))
            # Valor fixo no mod (o stat só liga), tag que não é condição simples e tipo LIST não cabem aqui.
            if kind is None or ("value" in mod and kind != "flag"):
                entries = None
                break
            when = [{"mod_flag": f} for f in mod.get("flags", [])]
            keywords = [{"keyword": k} for k in mod.get("keyword_flags", [])]
            if keywords:
                when.append(keywords[0] if len(keywords) == 1 else {"any": keywords})
            bad, percent_of = False, None
            for tag in mod.get("tags", []):
                if tag.get("type") == "Condition" and set(tag) <= {"type", "var", "neg"}:
                    cond = {"flag": tag["var"]}
                    when.append({"not": cond} if tag.get("neg") else cond)
                elif tag.get("type") == "ActorCondition" and tag.get("actor") == "enemy" and set(tag) <= {"type", "actor", "var", "neg"}:
                    # Condição do inimigo (`Cond::EnemyFlag`): "more damage per different elemental ailment on target".
                    cond = {"enemy_flag": tag["var"]}
                    when.append({"not": cond} if tag.get("neg") else cond)
                elif tag.get("type") == "PercentStat" and set(tag) <= {"type", "stat", "percent"} and percent_of is None and target == "minion":
                    # ceil(valor do stat × saída[stat] do minion × percent / 100): `Scale::percent_of`.
                    percent_of = {"stats": [tag["stat"]], "percent": float(tag["percent"])}
                else:
                    bad = True
            if bad:
                entries = None
                break
            e = {"stat": mod["name"], "kind": kind, "mult": 1.0 if kind == "flag" else scale}
            if when:
                e["when"] = when
            if percent_of:
                e["scale"] = {"percent_of": percent_of}
            if target == "minion":
                e["target"] = "minion"
            e["origem"] = "skill"
            entries.append(e)
        if entries and mine:
            out[stat_id] = entries
            report["skill"].append(stat_id)
        elif mine or "MinionModifier" in json.dumps(entry):
            report["fora"][stat_id] = "SkillStatMap: mod de minion que não cabe (valor fixo, tag ou LIST)"
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    data = CALC / "gamedata" / args.versao
    pob = Path(engine_config()["pob_src_path"])
    passives = json.loads((data / "passives.json").read_text(encoding="utf-8"))
    taken = set(json.loads((data / "statmap.json").read_text(encoding="utf-8")))
    minions = json.loads((data / "minions.json").read_text(encoding="utf-8"))
    limits = {m["limit"] for m in minions["minions"].values() if m.get("limit")}
    dump = subprocess.run([engine_config()["luajit_path"], str(STATMAP_TOOLS / "dump_modcache.lua"), str(pob).replace("\\", "/")],
                          capture_output=True, check=True)
    cache = json.loads(dump.stdout.decode("utf-8"))
    conv = Converter((pob / "Data" / "Global.lua").read_text(encoding="utf-8"))
    conv.allow_scale = True
    report = {"aliados": {}, "companheiro": {}, "skill": [], "manual": [], "fora": {}}

    out = from_tree(passives, taken, cache, conv, report)
    ssm_path = data / "skillstatmap.json"
    if ssm_path.exists():
        for key, entries in from_skills(json.loads(ssm_path.read_text(encoding="utf-8")), limits, taken | set(out), report).items():
            out[key] = entries
    else:
        report["fora"]["skillstatmap.json"] = "arquivo ausente: stats de skill de minion não entraram"
    manual = json.loads((HERE / "manual.json").read_text(encoding="utf-8"))
    for key, item in manual.get("entradas", {}).items():
        if key not in taken and key not in out:
            out[key] = [dict(e, origem="manual") for e in item["mods"]]
            report["manual"].append(key)

    (data / "statmap_minion.json").write_text(json.dumps(out, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    report["fonte"] = {"pob": pob.parent.name, "arquivos": ["Data/ModCache.lua", "gamedata/skillstatmap.json", "tools/minion/manual.json"]}
    (HERE / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    print(f"statmap_minion.json: {len(out)} chaves ({len(report['companheiro'])} de Companion, {len(report['aliados'])} de aliados, {len(report['skill'])} de skill, "
          f"{len(report['manual'])} manuais); {len(report['fora'])} de fora (tools/minion/report.json)")


if __name__ == "__main__":
    main()
