"""Prepara as builds reais do teste de gabarito (`oracle/cases/60-real-builds.json`).

Uso (de qualquer pasta):
  python calc/tools/import/make_real_builds.py --survey   # só lista: cada XML de builds-teste/, nós antes e depois na árvore 1.0
  python calc/tools/import/make_real_builds.py            # grava calc/oracle/builds/reais/*.xml, manifesto e os casos

O motor só tem a árvore 1.0 e quase todos os XMLs de `builds-teste/` foram salvos na 0.5: o PoB 0.27 os abre na
árvore 0.5, que o motor não tem. Por isso cada build escolhida (`ESCOLHIDAS`) é aberta no PoB do Finder com o
`treeVersion` do Spec trocado para `1_0` (o PoB mantém os nós que existem e continuam ligados ao início da classe e
solta os outros) e salva de novo pelo próprio PoB (`export_build_xml`). O arquivo salvo é o que o caso mede: mesma
classe, nível, itens, gems e config do original; árvore 1.0; grupos de skill concedidos (item, nó, ataque básico)
recriados pelo PoB 0.27. O manifesto (`reais/manifesto.json`) guarda a origem, o sha1 e quantos nós ficaram.
`builds-teste/` é só leitura.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parent.parent
FINDER = CALC.parent
OUT = CALC / "oracle" / "builds" / "reais"
CASES = CALC / "oracle" / "cases" / "60-real-builds.json"

# (nome do caso, XML de origem relativo ao Finder, tipo). Variedade de classe, nível (15 a 92) e tipo de skill.
ESCOLHIDAS = [
    ("knight-squire-l92", "calc/oracle/builds/squire.xml", "personagem do autor (poe.ninja), ataque com escudo + companion"),
    ("duelist-maa-l15", "builds-teste/duelist-master-at-arms-starter/L15.xml", "ataque"),
    ("duelist-maa-l30", "builds-teste/duelist-master-at-arms-starter/L30.xml", "ataque"),
    ("duelist-maa-l45", "builds-teste/duelist-master-at-arms-starter/L45.xml", "ataque"),
    ("duelist-maa-l65", "builds-teste/duelist-master-at-arms-starter/L65.xml", "ataque"),
    ("duelist-maa-l75", "builds-teste/duelist-master-at-arms-starter/L75.xml", "ataque"),
    ("infernalist-ed-l15", "builds-teste/infernalist-ed/L15.xml", "DoT (Essence Drain)"),
    ("infernalist-ed-l45", "builds-teste/infernalist-ed/L45.xml", "DoT (Essence Drain)"),
    ("infernalist-ed-l75", "builds-teste/infernalist-ed/L75.xml", "DoT (Essence Drain)"),
    ("infernalist-flamewall-l33", "builds-teste/infernalist-flamewall/L33.xml", "spell + minions (Flame Wall, Raging Spirits)"),
    ("infernalist-flamewall-l65", "builds-teste/infernalist-flamewall/L65.xml", "spell + minions (Flame Wall, Raging Spirits)"),
    ("lich-ed-l32", "builds-teste/deadrabbit-crossbow-lich/L32.xml", "DoT (Essence Drain)"),
    ("lich-ed-l64", "builds-teste/deadrabbit-crossbow-lich/L64.xml", "DoT (Essence Drain)"),
    ("lich-ed-l90", "builds-teste/deadrabbit-crossbow-lich/L90.xml", "DoT (Essence Drain)"),
    ("oracle-totem-arc-l30", "builds-teste/oracle-totem-arc/L30.xml", "spell em totem (Arc)"),
    ("oracle-totem-arc-l60", "builds-teste/oracle-totem-arc/L60.xml", "spell em totem (Arc)"),
    ("oracle-plant-l45", "builds-teste/plant-oracle-druid-leveling-build-guide/L45.xml", "spell (Entangle)"),
    ("oracle-plant-l90", "builds-teste/plant-oracle-druid-leveling-build-guide/L90.xml", "spell (Entangle)"),
    ("oracle-werewolf-l73", "builds-teste/ninja-2c6b6-oracle-werewolf-gear-branco-l73.xml", "ataque em forma de fera (personagem do poe.ninja, gear branco)"),
    ("shaman-volcano-l30", "builds-teste/starter-shaman-volcano/L30.xml", "spell (Volcano)"),
    ("shaman-volcano-l75", "builds-teste/starter-shaman-volcano/L75.xml", "spell (Volcano)"),
    ("spiritwalker-twister-l45", "builds-teste/starter-spiritwalker-twister/L45.xml", "ataque de lança (Twister)"),
    ("spiritwalker-twister-l75", "builds-teste/starter-spiritwalker-twister/L75.xml", "ataque de lança (Twister)"),
    ("spiritwalker-wolfpack-l60", "builds-teste/spiritwalker-desbalanceada/L60.xml", "minion (Wolf Pack)"),
    ("spiritwalker-wolfpack-l90", "builds-teste/spiritwalker-desbalanceada/L90.xml", "minion (Wolf Pack)"),
    ("smith-shieldwall-l33", "builds-teste/starter-warrior-shieldwall-smith/L33.xml", "ataque com escudo (Shield Wall)"),
    ("smith-shieldwall-l75", "builds-teste/starter-warrior-shieldwall-smith/L75.xml", "ataque com escudo (Shield Wall)"),
    ("gemling-molten-blast-l80", "builds-teste/molten-blast/gemling-L80.xml", "ataque de projétil (Molten Blast)"),
    ("titan-molten-blast-l60", "builds-teste/molten-blast/titan-L60-v3.xml", "ataque de projétil (Molten Blast)"),
    ("warbringer-shieldwall-l70", "builds-teste/warbringer-shieldwall-l70.xml", "ataque com escudo (Shield Wall)"),
    ("monk-falling-thunder-l14", "builds-teste/monk-nivel14-falling-thunder.xml", "ataque de bastão (Falling Thunder), sem ascendência"),
]

FIELDS = ["Life", "Mana", "EnergyShield", "Spirit", "Str", "Dex", "Int", "Armour", "Evasion",
          "FireResist", "ColdResist", "LightningResist", "ChaosResist", "BlockChance", "EvadeChance",
          "PhysicalDamageReduction", "LifeUnreserved", "ManaUnreserved", "SpiritUnreserved", "LifeRegenRecovery",
          "ManaRegenRecovery", "EnergyShieldRecharge", "StunThreshold", "AilmentThreshold",
          "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken",
          "ChaosMaximumHitTaken", "TotalEHP", "EffectiveMovementSpeedMod", "Speed", "HitChance", "CritChance",
          "CritMultiplier", "AverageDamage", "TotalDPS", "TotalDotDPS", "CombinedDPS", "ManaCost"]
MINION_FIELDS = ["Life", "EnergyShield", "Armour", "Evasion", "FireResist", "ColdResist", "LightningResist",
                 "ChaosResist", "Speed", "HitChance", "CritChance", "AverageDamage", "TotalDPS", "CombinedDPS"]


def attr(text: str, name: str) -> str:
    m = re.search(r"\b" + name + r'="([^"]*)"', text)
    return m.group(1) if m else ""


def active_spec(xml: str) -> str:
    act = int(attr(re.search(r"<Tree[^>]*>", xml).group(0), "activeSpec") or 1)
    specs = re.findall(r"<Spec [^>]*>", xml)
    return specs[min(act, len(specs)) - 1]


def describe(xml: str) -> dict:
    b = re.search(r"<Build [^>]*>", xml).group(0)
    spec = active_spec(xml)
    groups = re.findall(r"<Skill\b([^>]*)>(.*?)</Skill>", xml, re.S)
    main = int(attr(b, "mainSocketGroup") or 1)
    gems = re.findall(r'nameSpec="([^"]*)"', groups[main - 1][1]) if 0 < main <= len(groups) else []
    return {"classe": attr(b, "className"), "ascendencia": attr(b, "ascendClassName"), "nivel": int(attr(b, "level") or 1),
            "arvore": attr(spec, "treeVersion"), "nos": len(re.findall(r"\d+", attr(spec, "nodes"))),
            "specs": len(re.findall(r"<Spec ", xml)), "skill_principal": gems[:1], "supports": gems[1:]}


def to_1_0(xml: str) -> str:
    return re.sub(r'(<Spec [^>]*treeVersion=")[^"]*(")', r"\g<1>1_0\g<2>", xml)


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--survey", action="store_true")
    args = ap.parse_args()
    os.chdir(FINDER)
    sys.path.insert(0, str(FINDER))
    from src.lab import Lab

    if args.survey:
        with Lab() as lab:
            for path in sorted((FINDER / "builds-teste").rglob("*.xml")):
                xml = path.read_text(encoding="utf-8")
                d = describe(xml)
                if d["specs"] > 1:
                    continue
                lab.load_xml(to_1_0(xml), "survey")
                kept = len(lab.req("get_tree")["tree"]["nodes"])
                print(f"{d['arvore']} {d['classe']}/{d['ascendencia']} L{d['nivel']} nós {d['nos']} -> {kept} "
                      f"{d['skill_principal']} | {path.relative_to(FINDER)}")
        return 0

    OUT.mkdir(parents=True, exist_ok=True)
    manifest, cases = [], []
    with Lab() as lab:
        for name, rel, kind in ESCOLHIDAS:
            src = FINDER / rel
            xml = src.read_text(encoding="utf-8")
            before = describe(xml)
            lab.load_xml(to_1_0(xml), name)
            stats = lab.stats(["Life"], minion=True)   # um cálculo: o PoB recria os grupos concedidos
            saved = lab.export_xml()
            after = describe(saved)
            target = OUT / f"{name}.xml"
            target.write_text(saved, encoding="utf-8", newline="\n")
            has_minion = bool(stats.get("minion"))
            entry = {"nome": name, "origem": rel, "origem_sha1": hashlib.sha1(xml.encode("utf-8")).hexdigest(),
                     "arquivo": str(target.relative_to(CALC)).replace("\\", "/"), "tipo": kind,
                     "arvore_origem": before["arvore"], "nos_origem": before["nos"], "nos_1_0": after["nos"],
                     "classe": after["classe"], "ascendencia": after["ascendencia"], "nivel": after["nivel"],
                     "skill_principal": after["skill_principal"], "supports": after["supports"], "minion_no_pob": has_minion}
            manifest.append(entry)
            lost = before["nos"] - after["nos"]
            nota = (f"Build real: {rel} ({kind}). Salva de novo pelo PoB 0.27.0 na árvore 1.0"
                    + (f" (origem na árvore {before['arvore']}: {after['nos']} de {before['nos']} nós ficaram, {lost} soltos pelo PoB)"
                       if before["arvore"] != "1_0" else f" ({after['nos']} nós)")
                    + ". Caso de medida do motor: difere por desenho, só entra com --reais. Inimigo e config: os do XML.")
            case = {"name": f"real-{name}", "xml": entry["arquivo"], "fields": FIELDS, "nota": nota}
            if has_minion:
                case["minion_fields"] = MINION_FIELDS
            cases.append(case)
            print(f"{name}: {after['classe']}/{after['ascendencia']} L{after['nivel']} nós {before['nos']} -> {after['nos']} "
                  f"{after['skill_principal']}{' +minion' if has_minion else ''}")
    (OUT / "manifesto.json").write_text(json.dumps(
        {"quando": datetime.now().isoformat(timespec="seconds"), "gerado_por": "calc/tools/import/make_real_builds.py",
         "builds": manifest}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    CASES.write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(cases)} casos em {CASES.relative_to(CALC)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
