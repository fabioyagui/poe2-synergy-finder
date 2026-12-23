"""Gera calc/oracle/cases/11-arvore2-*.json: um caso mínimo por correção da árvore (parte Núcleo).

Uso: python calc/tools/statmap/make_cases2.py   (usa o laboratório do Finder para achar o caminho até cada nó)

Cada entrada de SPECS diz a classe, o nível, os nós-alvo e os campos. O caminho até cada alvo é o do PoB
(`GetAllocationPath`), e os ids gravados são os que o PoB manteve. O gabarito é medido pelo `oracle/parity.py`.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent

# arquivo -> lista de casos: (nome, classe, ascendência, nível, nós-alvo, campos, extras da build, nota)
CLUB = "Rarity: Normal\nWooden Club\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"
ATTACK = {"items": [{"slot": "Weapon 1", "text": CLUB}], "skills": [{"gems": [{"name": "Armour Breaker", "level": 5, "quality": 0}]}],
          "main": {"group": 1, "part": 1}}
ATTACK_FIELDS = ["Speed", "AverageDamage", "TotalDPS"]


def attack(**config):
    # Sem `enemyLevel`: pelo laboratório o PoB só usa o nível do inimigo da config quando ele é igual ao do personagem
    # (o `ConfigTab:UpdateLevel` não roda de novo), então o caso fica com o padrão (nível do personagem).
    return dict(ATTACK, config=dict({"enemyIsBoss": "None"}, **config))


SPECS = {
    "11-arvore2-atributos.json": [
        ("arvore2-gemling-bonus-de-atributo-em-dobro", "Mercenary", "Gemling Legionnaire", 80, [58591],
         ["Str", "Dex", "Int", "Life", "Mana"], {},
         "Enhanced Effectiveness: 20% less Attributes e bônus inerentes de atributo em dobro (Life por Str, Mana por Int)."),
    ],
    "11-arvore2-atributos-ataque.json": [
        ("arvore2-gemling-accuracy-por-dex-em-dobro", "Mercenary", "Gemling Legionnaire", 80, [58591],
         ["Dex", "HitChance", "CritChance"] + ATTACK_FIELDS, attack(),
         "Enhanced Effectiveness com um ataque: a Accuracy por Dexterity também dobra (CalcPerform.lua, inherentAttributeMultiplier)."),
    ],
    "11-arvore2-efeito.json": [
        ("arvore2-titan-efeito-de-nos-pequenos", "Warrior", "Titan", 60, [30115, 10362, 10830, 38646, 3936],
         ["Life", "Armour", "Str"] + ATTACK_FIELDS,
         dict(attack(), items=ATTACK["items"] + [{"slot": "Helmet", "text": "Rarity: Normal\nSoldier Greathelm\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}]),
         "Hulking Form: 50% increased effect of Small Passive Skills (CalcSetup.lua, buildModListForNode: escala os nós pequenos fora da ascendência; 15% -> 22, 18% -> 27, +20 -> 30, 10% -> 15)."),
    ],
    "11-arvore2-tags.json": [
        ("arvore2-limit-total-velocidade-por-dex", "Ranger", None, 40, [31172], ["Dex"] + ATTACK_FIELDS, attack(),
         "Falcon Technique: 1% increased Attack Speed per 20 Dexterity, up to 12% (tag PerStat com limitTotal -> Mod::scale.limit_total)."),
        ("arvore2-upper-dano-melee-de-perto", "Warrior", None, 40, [57379], ATTACK_FIELDS, attack(enemyDistance=10),
         "In Your Face: 40% increased Melee Damage at Close Range (MultiplierThreshold enemyDistance com upper -> stat_at_most); inimigo a 1 m."),
        ("arvore2-upper-dano-melee-de-longe", "Warrior", None, 40, [57379], ATTACK_FIELDS, attack(enemyDistance=50),
         "O mesmo nó com o inimigo a 5 m: o modificador não vale."),
        ("arvore2-upper-dano-melee-distancia-padrao", "Warrior", None, 40, [57379], ATTACK_FIELDS, attack(),
         "O mesmo nó sem enemyDistance na config (o PoB aplica o placeholder 20)."),
        ("arvore2-percent-stat-mana-por-life", "Witch", "Lich", 60, [33570], ["Life", "Mana", "ManaRegenRecovery"], {},
         "Soulless Form: Regenerate Mana equal to 6% of maximum Life per second (tag PercentStat -> Mod::scale.percent_of)."),
        ("arvore2-percent-stat-armadura-por-requisito", "Warrior", None, 60, [59589], ["Armour", "Str"],
         {"items": [{"slot": "Helmet", "text": "Rarity: Normal\nSoldier Greathelm\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"},
                    {"slot": "Boots", "text": "Rarity: Normal\nIron Greaves\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}]},
         "Heavy Armour: Gain Armour equal to 150% of total Strength Requirements of equipped Boots, Gloves and Helmet (PercentStat sobre StrRequirementsOn<slot>)."),
    ],
}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    os.chdir(FINDER)
    sys.path.insert(0, str(FINDER))
    from src.lab import Lab
    with Lab() as lab:
        for file, specs in SPECS.items():
            cases = []
            for name, cls, asc, level, targets, fields, extra, nota in specs:
                nodes: list[int] = []
                for t in targets:
                    lab.new_build(cls, level, asc, nodes=nodes)
                    plan = lab.plan(t, allow_sockets=True)
                    nodes = sorted(set(nodes) | {int(n) for n in plan.get("required_ids", [])} | {t})
                lab.new_build(cls, level, asc, nodes=nodes)
                start = set()
                lab_nodes = lab.allocated()
                lab.new_build(cls, level, asc)
                start = lab.allocated()
                kept = sorted(lab_nodes - start)
                missing = [t for t in targets if t not in kept]
                if missing:
                    raise SystemExit(f"{name}: o PoB não manteve {missing}")
                build = {"class": cls, "level": level, "passives": kept}
                if asc:
                    build["ascendancy"] = asc
                build.update(extra)
                cases.append({"name": name, "build": build, "fields": fields, "nota": nota})
                print(f"{name}: {len(kept)} nós")
            (CALC / "oracle" / "cases" / file).write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
