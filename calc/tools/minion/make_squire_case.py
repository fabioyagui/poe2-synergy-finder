"""Monta oracle/cases/50-minion-squire-real.json: o personagem real do autor (oracle/builds/squire.xml, exportado do
PoB) com o Summon Squire dele (oracle/builds/squire-companion.json, lido do perfil no poe.ninja).

Uso: python calc/tools/minion/make_squire_case.py

O PoB 0.27.0 não calcula o Squire, então todo campo do Squire com gabarito vem em "esperado", e cada valor é uma
conta que este script refaz **a partir do texto do jogo**, por um caminho que não passa pelo motor:
- nível: nível do jogador - 1 ("Squire is one level lower than you");
- atributos pelo nível da gem: stat `additional_all_attributes` da skill no nível da gem (skills.json);
- atributos pelas gems encaixadas: +25 por atributo que a gem exige, dobrado se ela exige um só, contando as gems de
  skill e os supports (padrão do motor desde 2026-12-24; a leitura alternativa, "base de 50 por atributo e supports
  não contam", dá o mesmo painel e continua pendente de teste no jogo: calc/docs/squire.md, "Medições do autor");
- Dex e Int totais: o painel do Squire no jogo (medição do autor, 2026-12-23: Dexterity 208, Intelligence 208);
- atributos dos itens: soma das linhas "+N to Strength / Dexterity / Intelligence / all Attributes" do texto dos itens;
- Toughness: soma das linhas "Companions/Minions have N% increased maximum Life" dos nós alocados (texto da árvore).
O que não tem fonte (atributos, vida e defesas de base do monstro, dano total) fica fora de "esperado" e está em
calc/docs/squire.md, seção "O que medir no jogo".
"""
from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
BUILDS = CALC / "oracle" / "builds"
DATA = CALC / "gamedata" / "1.0"
PLAYER_SLOTS = ("Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Ring 3", "Belt")
ATTR = {"Strength": ("Str",), "Dexterity": ("Dex",), "Intelligence": ("Int",), "all Attributes": ("Str", "Dex", "Int")}


# Painel do Squire no jogo (medição do autor, 2026-12-23; calc/docs/squire.md, "Medições do autor no jogo").
PAINEL = {"Dex": 208, "Int": 208}

def item_attributes(text: str) -> dict[str, int]:
    out = {"Str": 0, "Dex": 0, "Int": 0}
    for line in text.splitlines():
        line = re.sub(r"\s*\((rune|implicit|enchant|desecrated|fractured)\)$", "", line.strip())
        m = re.fullmatch(r"\+(\d+) to (Strength|Dexterity|Intelligence|all Attributes)", line)
        if m:
            for attr in ATTR[m.group(2)]:
                out[attr] += int(m.group(1))
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    root = ET.parse(BUILDS / "squire.xml").getroot()
    info = root.find("Build")
    spec = root.find("Tree/Spec")
    nodes = [int(n) for n in spec.get("nodes").split(",")]
    over = spec.find("Overrides/AttributeOverride")
    choices = {}
    for key, attr in (("strNodes", "Str"), ("dexNodes", "Dex"), ("intNodes", "Int")):
        for n in filter(None, (over.get(key) or "").split(",")) if over is not None else []:
            choices[n] = attr
    items_root = root.find("Items")
    texts = {i.get("id"): "\n".join(l.strip() for l in (i.text or "").strip().splitlines()) + "\n" for i in items_root.findall("Item")}
    active = next(s for s in items_root.findall("ItemSet") if s.get("id") == items_root.get("activeItemSet"))
    items = [{"slot": s.get("name"), "text": texts[s.get("itemId")]} for s in active.findall("Slot")
             if s.get("name") in PLAYER_SLOTS and s.get("itemId") in texts]

    source = json.loads((BUILDS / "squire-companion.json").read_text(encoding="utf-8"))
    comp = source["companion"]
    companion = {"skill": comp["skill"], "level": comp["level"], "quality": comp.get("quality", 0),
                 "items": comp["items"], "skills": comp["skills"]}
    build = {"class": info.get("className"), "ascendancy": info.get("ascendClassName"), "level": int(info.get("level")),
             "passives": nodes, "attribute_choices": choices, "items": items, "companions": [companion]}
    # Medidas do jogo que o autor gravou com `tools/minion/squire_check.py --gravar` (parâmetros de `build.config`).
    measured = BUILDS / "squire-config.json"
    if measured.exists():
        build["config"] = json.loads(measured.read_text(encoding="utf-8"))

    # --- contas à mão a partir do texto do jogo ---
    skills = json.loads((DATA / "skills.json").read_text(encoding="utf-8"))
    squire = skills["skills"]["SquireCompanionPlayer"]["stat_sets"][0]
    row = next(l for l in squire["levels"] if l["level"] == comp["level"])
    from_level = row["values"][squire["stats"].index("additional_all_attributes")] + comp.get("quality", 0)
    per_gem = next(c["value"] for c in squire["constant_stats"] if c["id"] == "mercenary_companion_attributes_per_socketed_gem_of_attribute")
    gems = {g["name"]: g for g in skills["gems"].values()}
    from_gems = {"Str": 0, "Dex": 0, "Int": 0}
    from_supports = {"Str": 0, "Dex": 0, "Int": 0}
    detail = []
    for group in comp["skills"]:
        for i, g in enumerate(group["gems"]):
            req = {"Str": gems[g["name"]]["req_str"], "Dex": gems[g["name"]]["req_dex"], "Int": gems[g["name"]]["req_int"]}
            needed = [a for a, v in req.items() if v > 0]
            bonus = per_gem * (2 if len(needed) == 1 else 1)
            for a in needed:
                (from_gems if i == 0 else from_supports)[a] += bonus
            detail.append(f"{g['name']} ({'skill' if i == 0 else 'support'}): {'/'.join(needed) or 'nenhum'} +{bonus:g}")
    from_items = {"Str": 0, "Dex": 0, "Int": 0}
    for item in comp["items"]:
        for a, v in item_attributes(item["text"]).items():
            from_items[a] += v
    passives = {n["id"]: n for n in json.loads((DATA / "passives.json").read_text(encoding="utf-8"))}
    toughness, life_lines = 0, []
    for n in nodes:
        for line in passives.get(n, {}).get("stats", []):
            m = re.fullmatch(r"(Companions|Minions) have (\d+)% increased maximum Life", line.get("text", ""))
            if m:
                toughness += int(m.group(2))
                life_lines.append(f"{passives[n]['name']} {m.group(2)}%")

    esperado = {
        "minion.Level": build["level"] - 1,
        "minion.AttributesFromGemLevel": from_level,
        "minion.StrFromSocketedGems": from_gems["Str"] + from_supports["Str"],
        "minion.DexFromSocketedGems": from_gems["Dex"] + from_supports["Dex"],
        "minion.IntFromSocketedGems": from_gems["Int"] + from_supports["Int"],
        # Painel do Squire no jogo (autor, 2026-12-23), com este mesmo personagem e esta mesma gem. Só Dex e Int: o Str
        # do painel (1.210) depende do Str do dono na hora da captura, que não foi anotado, e não entra.
        "minion.Dex": PAINEL["Dex"], "minion.Int": PAINEL["Int"],
        "minion.StrFromItems": from_items["Str"], "minion.DexFromItems": from_items["Dex"], "minion.IntFromItems": from_items["Int"],
        "minion.Toughness": toughness,
    }
    # Skills diferentes que o Squire tem (a primeira gem de cada grupo; as duas passam na regra Melee/Warcry/Mark).
    different = sorted({g["gems"][0]["name"] for g in comp["skills"]})
    esperado["minion.SquireDifferentSkills"] = len(different)
    esperado["minion.SkillCount"] = len(comp["skills"])
    # Infernal Cry: "Empowered Attacks Gain {0}% of damage as extra Fire damage" no nível da gem + 0,5 por 1% de qualidade.
    cry_gem = next((g["gems"][0] for g in comp["skills"] if g["gems"][0]["name"] == "Infernal Cry"), None)
    cry_gain = None
    if cry_gem:
        cry = skills["skills"]["InfernalCryPlayer"]
        cry_set = cry["stat_sets"][0]
        cry_stat = "infernal_cry_exerted_attack_all_damage_%_to_gain_as_fire_%"
        cry_row = next(l for l in cry_set["levels"] if l["level"] == cry_gem["level"])
        per_quality = next(q["value"] for q in cry["quality_stats"] if q["id"] == cry_stat)
        cry_gain = cry_row["values"][cry_set["stats"].index(cry_stat)] + per_quality * cry_gem.get("quality", 0)
        esperado["minion.InfernalCryGainAsFire"] = cry_gain
    # Crown of Eyes: a linha sem "at N% of their value" vale 100%.
    if any("Increases and Reductions to Spell damage also apply to Attacks" in l for i in comp["items"] for l in i["text"].split("\n")):
        esperado["minion.SpellDamageAppliesToAttacks"] = 100
    nota = (
        "Personagem real do autor (squire.xml: Duelist Knight 92, árvore e itens; sem as skills do jogador, que não mudam o Squire) "
        "com o Summon Squire de squire-companion.json (gem nível %d). O PoB 0.27.0 não calcula o Squire: os campos minion.* com "
        "gabarito vêm de 'esperado', contas refeitas por tools/minion/make_squire_case.py a partir do texto do jogo: "
        "Level = %d - 1 ('Squire is one level lower than you'); AttributesFromGemLevel = %g ('Squire has {0} to all Attributes', "
        "nível %d da gem); *FromSocketedGems: +%g por atributo exigido, dobrado em gem de um atributo só, contando as gems de skill "
        "[%s] e os supports (Str +%g, Dex +%g, Int +%g; padrão desde 2026-12-24: o painel do jogo mostra Dex 208 e Int 208, e o autor "
        "confirmou que a linha é por gem encaixada; a leitura alternativa, base de 50 por atributo com supports fora, dá o mesmo "
        "número e segue pendente de teste no jogo); minion.Dex e minion.Int = painel do Squire no jogo (autor, 2026-12-23); "
        "*FromItems: soma das linhas de "
        "atributo dos 6 itens (Str %g, Dex %g, Int %g); Toughness = soma dos 'increased maximum Life' de Companions/Minions nos nós "
        "alocados [%s], que no Squire viram Toughness a 100%%; SquireDifferentSkills e SkillCount = skills diferentes "
        "que ele tem encaixadas e pode usar; InfernalCryGainAsFire = valor do stat da gem no nível dela + 0,5 por 1%% de qualidade "
        "('Empowered Attacks Gain {0}%% of damage as extra Fire damage'); SpellDamageAppliesToAttacks = 100 (linha da Crown of Eyes). "
        "minion.StrFromOwner (Sturdy Ally, 'Companions gain your Strength') tem de ser igual ao Str do jogador (campo Str, gabarito do "
        "PoB). SEM GABARITO, pendentes de teste no jogo (calc/docs/squire.md): minion.Str total (falta a base do monstro, contada 0; o painel mostrou 1.210 com o Str do dono da hora, não "
        "anotado), minion.Life, resistências finais, Multiplier:SquireSkillsUsedRecently (padrão: todas as skills dele em 8 s) e o "
        "dano: minion.TotalDPS, minion.AverageDamage e minion.CombinedDPS (por segundo: TotalDPS + DoT) são a Sunder do Squire calculada pela API da parte Ataque com as armas e os mods "
        "que ele veste, com Iron Will pela Crown of Eyes, Rage 0 e Infernal Cry 0 enquanto a config não disser quanto "
        "(squireRage, squireInfernalCryUptime); são saída do motor sob as hipóteses de docs/squire.md, não números conferidos. "
        "Parâmetros medidos no jogo entram por oracle/builds/squire-config.json (tools/minion/squire_check.py --gravar)."
    ) % (comp["level"], build["level"], from_level, comp["level"], per_gem, "; ".join(detail), from_supports["Str"], from_supports["Dex"],
         from_supports["Int"], from_items["Str"], from_items["Dex"], from_items["Int"], ", ".join(life_lines))
    case = {
        "name": "minion-squire-real", "nota": nota, "build": build,
        "fields": ["Str", "Dex", "Int"],
        "minion_fields": ["Level", "AttributesFromGemLevel", "StrFromSocketedGems", "DexFromSocketedGems", "IntFromSocketedGems",
                          "StrFromItems", "DexFromItems", "IntFromItems", "Toughness", "SquireDifferentSkills", "SkillCount",
                          "InfernalCryGainAsFire", "SpellDamageAppliesToAttacks", "Multiplier:SquireSkillsUsedRecently", "AverageDamage",
                          "StrFromOwner", "Str", "Dex", "Int", "Life", "FireResist", "ColdResist", "LightningResist", "ChaosResist",
                          "TotalDPS"],
        "esperado": esperado,
    }
    out = CALC / "oracle" / "cases" / "50-minion-squire-real.json"
    out.write_text(json.dumps([case], ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(esperado, ensure_ascii=False))
    print("supports:", from_supports, "| gems:", detail)
    print("vida:", life_lines)


if __name__ == "__main__":
    main()
