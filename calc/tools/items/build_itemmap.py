"""Gera gamedata/<versão>/itemmap.json: linha de mod de item (texto) -> modificadores do motor.

Uso: python calc/tools/items/build_itemmap.py [--versao 1.0]

Os mods de item no PoB só têm texto. Aqui cada linha vira um **molde** (números trocados por `#`) e o molde só entra
se o ModParser do próprio PoB confirmar a regra: a linha de amostra e duas variações com os números trocados são
lidas pelo PoB de verdade (`pob_oracle.lua`), e cada número do mod tem de sair como constante ou como `k × número da
linha` nas três. Molde que não confirma fica só com a linha exata da amostra (`lines`). Nada é aproximado.

Linhas candidatas (todas do PoB instalado ou dos dados já exportados dele):
- chaves de `Data/ModCache.lua` (lidas com `tools/statmap/dump_modcache.lua`);
- `items.json`: linhas dos mods, implícitos das bases, runas e bônus de vínculo;
- `Data/Uniques/**/*.lua`: linhas dos uniques;
- `tools/items/extra_lines.txt` e os itens de `oracle/builds/` (com `reais/`), `oracle/cases/3[01]-itens*.json` e
  `oracle/cases/21-defesa2*.json`.

A conversão mod do PoB -> entrada do motor é o `Converter` de `tools/statmap/build_statmap.py` (a mesma da árvore).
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
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(CALC / "tools" / "statmap"))
from build_statmap import Converter, NoFit, engine_config  # noqa: E402
import build_jewel_radius  # noqa: E402
import build_scalability  # noqa: E402
import pob_oracle  # noqa: E402

NUM = re.compile(r"\d+(?:\.\d+)?")
RANGE = re.compile(r"\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)")
ANTONYM = {"increased": "reduced", "reduced": "increased", "more": "less", "less": "more"}
TAGS = re.compile(r"\{[^}]*\}")
FLAG_SUFFIX = re.compile(r" \([a-z]+\)")


def antonym(line: str) -> str:
    """`-10% increased X` -> `10% reduced X`, como `itemLib.applyRange` (Modules/ItemTools.lua) faz antes do parser."""
    return re.sub(r"-(\d+\.?\d*%) ([A-Za-z]+)", lambda m: f"{m.group(1)} {ANTONYM[m.group(2)]}" if m.group(2) in ANTONYM else m.group(0), line)


def clean(line: str) -> str:
    """Tira as marcas de linha do PoB e do jogo: `{tags:...}`, ` (rune)`, `Bonded: `."""
    line = FLAG_SUFFIX.sub("", TAGS.sub("", line)).strip()
    return re.sub(r"^Bonded:\s+", "", line)


def sample_of(line: str) -> str:
    """Linha com faixas `(a-b)` -> linha com o mínimo de cada faixa (só para servir de amostra do molde)."""
    def low(m):
        return m.group(1)
    line = RANGE.sub(low, line)
    return antonym(line.replace("+-", "-"))


def template(line: str) -> tuple[str, list[float]]:
    """Chave do molde e os números da linha, na ordem. `calc-items` (`itemmap::template_of`) faz o mesmo."""
    text = re.sub(r"\s+", " ", antonym(line)).strip().lower()
    args: list[float] = []

    def take(m):
        args.append(float(m.group(0)))
        return "#"
    return NUM.sub(take, text), args


def fmt(v: float) -> str:
    return str(int(v)) if float(v).is_integer() else f"{v:.2f}".rstrip("0").rstrip(".")


def probe(line: str, variant: int) -> str:
    """A linha com cada número trocado: variação 1 soma i, variação 2 dobra e soma 3 + 2i (i = posição)."""
    i = 0

    def swap(m):
        nonlocal i
        i += 1
        v = float(m.group(0))
        return fmt(v + i if variant == 1 else v * 2 + 3 + 2 * i)
    return NUM.sub(swap, line)


def prepare(mod: dict) -> tuple[dict, dict]:
    """Separa o que `Classes/Item.lua` lê antes do cálculo: tags InSlot/SlotNumber (mão) e se o mod pode ser local
    (`calcLocal`: sem keywordFlags e sem tag, ou com InSlot em primeiro)."""
    tags = mod.get("_tags") or []
    if any(not isinstance(t, dict) for t in tags):
        raise NoFit("tag que não é tabela")
    meta: dict = {}
    if not tags:
        meta["notags"] = True
    if not mod.get("keywordFlags") and (not tags or tags[0].get("type") == "InSlot"):
        meta["local"] = True
    rest = []
    for tag in tags:
        if tag.get("type") in ("InSlot", "SlotNumber") and set(tag) <= {"type", "num"}:
            meta["slot_num"] = tag["num"]
        else:
            rest.append(slot_tag(tag))
    out = dict(mod)
    if rest:
        out["_tags"] = rest
    else:
        out.pop("_tags", None)
    return out, meta


# Saídas do ator que o motor escreve antes de qualquer leitura por `Scale::percent_of` vinda de item (pools, defesas
# e atributos). Outras saídas do PoB (`AccuracyOnWeapon 1`, `StrRequirementsOnBoots`, `LifeCost`...) ficam de fora.
PERCENT_OF_OUTPUTS = {"Life", "Mana", "EnergyShield", "Armour", "Evasion", "Str", "Dex", "Int", "Spirit",
                      "ArmourOnHelmet", "ArmourOnGloves", "ArmourOnBoots", "ArmourOnBody Armour"}

RARITY = {"NORMAL": "Normal", "MAGIC": "Magic", "RARE": "Rare", "UNIQUE": "Unique"}


def slot_tag(tag: dict) -> dict:
    """Tags por slot do PoB viradas condição do motor (CONTRATO.md, "Defesa 2"):
    - `SlotName` (`Classes/ModStore.lua`, EvalMod: vale só com `cfg.slotName` igual) -> `Condition` com
      `SlotName:<slot>`, que `primary-defences` liga durante a conta de cada peça;
    - `ItemCondition` só com `rarityCond` ("Body Armour grants ...") -> `Condition` com `<Raridade>ItemIn<slot>`, que
      os itens ligam. O slot passa pela mesma normalização do PoB (minúsculas, inicial maiúscula por palavra);
      `{SlotName}` fica para `calc-items` trocar ao vestir."""
    t = tag.get("type")
    if t == "SlotName" and set(tag) <= {"type", "slotName", "slotNameList", "neg"}:
        names = tag.get("slotNameList") or [tag["slotName"]]
        out = {"type": "Condition"}
        if len(names) == 1:
            out["var"] = f"SlotName:{names[0]}"
        else:
            out["varList"] = [f"SlotName:{n}" for n in names]
        if tag.get("neg"):
            out["neg"] = True
        return out
    if t == "ItemCondition" and set(tag) <= {"type", "itemSlot", "rarityCond", "neg"} and tag.get("rarityCond") in RARITY:
        raw = str(tag["itemSlot"])
        slot = raw if "{" in raw else " ".join(w[:1].upper() + w[1:] for w in raw.lower().split())
        out = {"type": "Condition", "var": f"{RARITY[tag['rarityCond']]}ItemIn{slot}"}
        if tag.get("neg"):
            out["neg"] = True
        return out
    return tag


def convert(conv: Converter, answer: dict) -> list[dict]:
    """Resposta do oráculo para uma linha -> entradas do motor. NoFit se o PoB não lê tudo ou algo não cabe."""
    if "error" in answer:
        raise NoFit("erro do ModParser")
    if answer["mods"] is None:
        raise NoFit("o PoB não lê a linha")
    if answer["extra"]:
        raise NoFit("o PoB lê só parte da linha")
    out = []
    for mod in answer["mods"]:
        if not isinstance(mod, dict) or "name" not in mod or "type" not in mod:
            raise NoFit("mod sem nome ou tipo")
        special = gem_property(mod) or ally_aura(conv, mod)
        if special is not None:
            out.append(special)
            continue
        prepared, meta = prepare(mod)
        try:
            entry = conv.convert(prepared)
        except (KeyError, TypeError, AttributeError) as e:
            raise NoFit(f"mod de forma inesperada: {type(e).__name__}")
        pct = (entry.get("scale") or {}).get("percent_of")
        if pct:
            missing = [x for x in pct["stats"] if x not in PERCENT_OF_OUTPUTS]
            if missing:
                # Saída que o motor não escreve valeria 0 e a linha sumiria calada: fica recusada, com o nome.
                raise NoFit(f"tag PercentStat de saída que o motor não escreve ({', '.join(missing)})")
        entry.update(meta)
        out.append(entry)
    return out


def bare(mod: dict) -> bool:
    """Sem flags, keywordFlags nem tags no mod de fora."""
    return not mod.get("flags") and not mod.get("keywordFlags") and not mod.get("_tags")


def gem_property(mod: dict) -> dict | None:
    """`GemProperty` LIST ("+# to Level of all Cold Spell Skills", Modules/ModParser.lua) -> modificador `base` com o
    nome `GemProperty:<key>:<palavras com +>[:<reqStr|reqDex|reqInt>]`. Quem monta a skill (calc-offence,
    `gem_property_bonus`) compara as palavras com a gem como `applyGemMods`/`calcLib.gemIsType` do PoB."""
    if mod.get("name") != "GemProperty" or mod.get("type") != "LIST" or not bare(mod):
        return None
    v = mod.get("value")
    if not isinstance(v, dict) or v.get("key") not in ("level", "quality") or not isinstance(v.get("value"), (int, float)):
        raise NoFit("GemProperty de forma inesperada")
    words = v.get("keywordList") or ([v["keyword"]] if v.get("keyword") else None)
    if not words or set(v) - {"key", "value", "keyOfScaledMod", "keyword", "keywordList", "gemRequirements"}:
        raise NoFit("GemProperty de forma inesperada")
    name = f"GemProperty:{v['key']}:" + "+".join(str(w) for w in words)
    reqs = v.get("gemRequirements")
    if reqs:
        if not isinstance(reqs, dict) or len(reqs) != 1 or list(reqs.values()) != [1]:
            raise NoFit("GemProperty com gemRequirements inesperado")
        name += ":" + next(iter(reqs))
    return {"stat": name, "kind": "base", "value": float(v["value"])}


def ally_aura(conv: Converter, mod: dict) -> dict | None:
    """`ExtraAura` LIST com `onlyAllies` ("Allies in your Presence ...") -> o mod de dentro com `target: minion`:
    não vale para o jogador e o PoB o põe no minion (Modules/CalcPerform.lua, "Check for extra auras")."""
    if mod.get("name") != "ExtraAura" or mod.get("type") != "LIST":
        return None
    v = mod.get("value")
    if not bare(mod) or not isinstance(v, dict) or v.get("onlyAllies") is not True or set(v) - {"mod", "onlyAllies"}:
        raise NoFit("tipo LIST (ExtraAura) sem onlyAllies")
    inner = v.get("mod")
    if not isinstance(inner, dict) or "name" not in inner or "type" not in inner:
        raise NoFit("ExtraAura sem mod dentro")
    try:
        entry = conv.convert(dict(inner))
    except (KeyError, TypeError, AttributeError) as e:
        raise NoFit(f"mod de forma inesperada: {type(e).__name__}")
    if entry.get("target") not in (None, "own"):
        raise NoFit("ExtraAura com alvo dentro")
    entry["target"] = "minion"
    return entry


def close(a: float, b: float) -> bool:
    return abs(a - b) <= 1e-9 * max(1.0, abs(a), abs(b))


def bind(values: list[float], args: list[list[float]]) -> tuple[float, int | None] | None:
    """Um número do mod nas 3 leituras -> (mult, arg) com valor = mult × arg, ou (valor, None) se constante."""
    if all(close(v, values[0]) for v in values):
        return values[0], None
    found = None
    for i in range(len(args[0])):
        if args[0][i] == 0:
            continue
        k = values[0] / args[0][i]
        if all(close(v, k * a[i]) for v, a in zip(values, args)):
            if found is not None:
                return None  # dois números explicam o valor: não dá para dizer qual
            found = (k, i)
    return found


def fit(readings: list[list[dict]], args: list[list[float]]) -> list[dict] | None:
    """Junta as 3 leituras do molde numa regra; None se a estrutura muda ou um número não é constante nem k × número."""
    first = readings[0]
    if any(len(r) != len(first) for r in readings):
        return None
    rule = []
    for idx, entry in enumerate(first):
        others = [r[idx] for r in readings]

        def skeleton(e):
            e = json.loads(json.dumps(e))
            e.pop("value", None)
            if "per" in e:
                e["per"].pop("div", None)
                e["per"].pop("limit", None)
            sc = e.get("scale") or {}
            sc.pop("limit_total", None)
            if "percent_of" in sc:
                sc["percent_of"].pop("percent", None)
            return e
        if any(skeleton(o) != skeleton(entry) for o in others):
            return None
        out = skeleton(entry)
        b = bind([o["value"] for o in others], args)
        if b is None:
            return None
        out["mult"] = b[0]
        if b[1] is not None:
            out["arg"] = b[1]
        if "per" in entry:
            d = bind([float(o["per"].get("div", 1)) for o in others], args)
            if d is None or (d[1] is not None and not close(d[0], 1.0)):
                return None
            if d[1] is None:
                out["per"]["div"] = d[0]
            else:
                out["per"]["div"] = 1.0
                out["div_arg"] = d[1]
            if any("limit" in o["per"] for o in others):
                if not all("limit" in o["per"] for o in others):
                    return None
                lim = bind([float(o["per"]["limit"]) for o in others], args)
                if lim is None or (lim[1] is not None and not close(lim[0], 1.0)):
                    return None
                if lim[1] is None:
                    out["per"]["limit"] = lim[0]
                else:
                    out["limit_arg"] = lim[1]
        if "scale" in entry:
            # `Mod::scale` (PercentStat, limitTotal): o percentual e o teto são fixos ou um número da linha.
            scs = [o["scale"] for o in others]
            if "percent_of" in entry["scale"]:
                pct = bind([float(sc["percent_of"]["percent"]) for sc in scs], args)
                if pct is None or (pct[1] is not None and not close(pct[0], 1.0)):
                    return None
                if pct[1] is None:
                    out["scale"]["percent_of"]["percent"] = pct[0]
                else:
                    out["scale"]["percent_of"]["percent"] = 0.0
                    out["percent_arg"] = pct[1]
            if "limit_total" in entry["scale"]:
                lt = bind([float(sc["limit_total"]) for sc in scs], args)
                if lt is None or (lt[1] is not None and not close(lt[0], 1.0)):
                    return None
                if lt[1] is None:
                    out["scale"]["limit_total"] = lt[0]
                else:
                    out["limit_total_arg"] = lt[1]
        rule.append(out)
    return rule


def candidates(pob: Path, versao: str) -> dict[str, int]:
    """Linha de amostra -> quantas vezes aparece nas fontes."""
    lines: collections.Counter = collections.Counter()

    def add(text: str, n: int = 1):
        for part in str(text).split("\n"):
            part = clean(part)
            if part and len(part) < 400:
                lines[sample_of(part)] += n
    dump = subprocess.run([engine_config()["luajit_path"], str(CALC / "tools" / "statmap" / "dump_modcache.lua"), str(pob).replace("\\", "/")],
                          capture_output=True, check=True)
    for line in json.loads(dump.stdout.decode("utf-8")):
        add(line)
    items = json.loads((CALC / "gamedata" / versao / "items.json").read_text(encoding="utf-8"))
    for mod in items["mods"].values():
        for line in mod.get("lines", []):
            add(line)
    for base in items["bases"].values():
        for line in base.get("implicit", []) or []:
            add(line)
    for rune in items["runes"].values():
        for slot in rune["slots"].values():
            for line in slot.get("lines", []) + (slot.get("bonded") or {}).get("lines", []):
                add(line)
    for path in (pob / "Data" / "Uniques").rglob("*.lua"):
        for block in re.findall(r"\[\[(.*?)\]\]", path.read_text(encoding="utf-8"), flags=re.S):
            for line in block.strip().split("\n")[2:]:
                if not re.match(r"^(Variant|Version|League|Source|Implicits|Selected|Has |Requires|LevelReq|Sockets|Limited|Radius|Upgrade|Unreleased|Base Variant|Quality|Spirit|Rune|Charm)\b", line.strip()):
                    add(line)
    extra = HERE / "extra_lines.txt"
    if extra.exists():
        for line in extra.read_text(encoding="utf-8").splitlines():
            add(line)
    builds = [p for p in (CALC / "oracle" / "builds").rglob("*.xml")]
    for path in builds + list((CALC / "oracle" / "cases").glob("3[012]-itens*.json")) + list((CALC / "oracle" / "cases").glob("21-defesa2*.json")):
        text = path.read_text(encoding="utf-8")
        if path.suffix == ".json":
            for m in re.finditer(r'"text"\s*:\s*("(?:[^"\\]|\\.)*")', text):
                for line in json.loads(m.group(1)).split("\n"):
                    add(line)
        else:
            for block in re.findall(r"<Item[^>]*>(.*?)</Item>", text, flags=re.S):
                for line in block.split("\n"):
                    if "<" not in line:
                        add(line)
    return dict(lines)


def apply_to_armour(pob: Path, versao: str) -> list[int]:
    """Ids dos nós que o `tree.json` do PoB marca com `applyToArmour` (Smith of Kitava e Weapon Mastery): os
    notáveis alocados entre eles contam em `Multiplier:AllocatedConnectedNotable` (CalcSetup.lua)."""
    tree = json.loads((pob / "TreeData" / versao.replace(".", "_") / "tree.json").read_text(encoding="utf-8"))
    return sorted(int(n["skill"]) for n in tree["nodes"].values() if n.get("applyToArmour") and "skill" in n)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    pob = Path(engine_config()["pob_src_path"])
    conv = Converter((pob / "Data" / "Global.lua").read_text(encoding="utf-8"))
    conv.allow_scale = True  # o itemmap tem `scale` desde 2026-12-24 (`ItemMapEntry::scale`)
    cands = candidates(pob, args.versao)
    by_template: dict[str, list[str]] = collections.defaultdict(list)
    for line in cands:
        by_template[template(line)[0]].append(line)
    asks: set[str] = set()
    for key, samples in by_template.items():
        samples.sort(key=lambda s: (-cands[s], s))
        asks.add(samples[0])
        if NUM.search(samples[0]):
            asks.update((probe(samples[0], 1), probe(samples[0], 2)))
        asks.update(samples[1:4])
    print(f"{len(cands)} linhas candidatas, {len(by_template)} moldes, {len(asks)} leituras no PoB")
    answer = pob_oracle.ask(lines=sorted(asks), data=True)
    read = answer["lines"]

    templates: dict[str, list[dict]] = {}
    exact: dict[str, list[dict]] = {}
    why: collections.Counter = collections.Counter()
    rejected: dict[str, str] = {}
    for key, samples in sorted(by_template.items()):
        main_sample = samples[0]
        try:
            base = convert(conv, read[main_sample])
        except NoFit as e:
            why[str(e).split(" (")[0]] += 1
            rejected[key] = str(e)
            continue
        if not NUM.search(main_sample):
            templates[key] = [dict({k: v for k, v in e.items() if k != "value"}, mult=e["value"]) for e in base]
            continue
        probes = [main_sample, probe(main_sample, 1), probe(main_sample, 2)]
        try:
            readings = [base] + [convert(conv, read[p]) for p in probes[1:]]
            rule = fit(readings, [template(p)[1] for p in probes])
        except NoFit:
            rule = None
        if rule is not None:
            # As outras amostras reais do molde têm de dar o mesmo pela regra.
            for other in samples[1:4]:
                try:
                    got = convert(conv, read[other])
                except NoFit:
                    rule = None
                    break
                a = template(other)[1]
                want = [e["mult"] * (a[e["arg"]] if "arg" in e else 1.0) for e in rule]
                if len(got) != len(want) or any(not close(g["value"], w) for g, w in zip(got, want)):
                    rule = None
                    break
        if rule is not None:
            templates[key] = rule
        else:
            why["molde não confirmado: só as linhas exatas"] += 1
            for s in samples[:4]:
                try:
                    got = convert(conv, read[s])
                except NoFit:
                    continue
                exact[re.sub(r"\s+", " ", antonym(s)).strip().lower()] = [dict({k: v for k, v in e.items() if k != "value"}, mult=e["value"]) for e in got]

    # Linhas que o ModParser não lê e o jogo resolve com uma flag que o motor já tem (tools/items/manual.json, cada uma
    # com a fonte). Se o PoB passar a ler a linha, vale a leitura dele.
    manual = json.loads((HERE / "manual.json").read_text(encoding="utf-8"))["moldes"]
    for key, item in manual.items():
        if key not in templates:
            templates[key] = item["mods"]
            rejected.pop(key, None)

    out = {
        "source": {"pob": pob.parent.name, "mods": "Modules/ModParser.lua do PoB, lido por tools/items/pob_oracle.lua",
                   "linhas": "Data/ModCache.lua, Data/Uniques, gamedata items.json, oracle/builds, tools/items/extra_lines.txt",
                   "weapon_types": "Modules/Data.lua (data.weaponTypeInfo, data.unarmedWeaponData)",
                   "apply_to_armour": "TreeData/<versão>/tree.json (nós com applyToArmour)"},
        "templates": templates,
        "lines": exact,
        "weapon_types": {name: {"flag": info["flag"], "one_hand": bool(info.get("oneHand")), "melee": bool(info.get("melee")),
                                **({"label": info["label"]} if info.get("label") else {})}
                         for name, info in sorted(answer["weaponTypeInfo"].items())},
        "unarmed": {cid: {"physical_min": w["PhysicalMin"], "physical_max": w["PhysicalMax"], "attack_rate": w["AttackRate"],
                          "crit_chance": w["CritChance"]} for cid, w in sorted(answer["unarmedWeaponData"].items())},
        "apply_to_armour": apply_to_armour(pob, args.versao),
        "jewel_radius": build_jewel_radius.collect(args.versao),
    }
    out["source"]["jewel_radius"] = out["jewel_radius"].pop("source")
    build_scalability.merge(out, build_scalability.collect())
    path = CALC / "gamedata" / args.versao / "itemmap.json"
    path.write_text(json.dumps(out, ensure_ascii=False, indent=None, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    report = {"candidatas": len(cands), "moldes": len(by_template), "moldes_modelados": len(templates), "linhas_exatas": len(exact),
              "motivos": dict(why.most_common()),
              "recusados_mais_frequentes": sorted(((sum(cands[s] for s in by_template[k]), k, r) for k, r in rejected.items()), reverse=True)[:80]}
    (HERE / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{path.relative_to(CALC)}: {path.stat().st_size} bytes; {len(templates)} moldes, {len(exact)} linhas exatas")
    print(json.dumps(report["motivos"], ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
