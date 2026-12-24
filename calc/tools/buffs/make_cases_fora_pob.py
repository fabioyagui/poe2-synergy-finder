"""Monta oracle/cases/53-regras-fora-do-pob.json: regras do jogo que o PoB 0.27.0 não calcula, com gabarito do PoB.

Uso: python calc/tools/buffs/make_cases_fora_pob.py

O PoB ignora a linha ou a skill; o lado dele recebe o mesmo efeito escrito em `config.customMods` (que o motor não lê).
O que o caso prova é o caminho do efeito e a conta que vem depois; os números das linhas equivalentes estão na nota.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "minion"))
from make_cases2 import DAMAGE, SPIRIT, build, gems  # noqa: E402

CALC = Path(__file__).resolve().parents[2]
MACE = {"slot": "Weapon 1", "text": "Rarity: Normal\nFelled Greatclub\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}
GLOVES = {"slot": "Gloves", "text": "Rarity: Unique\nBlueflame Bracers\nGoldcast Cuffs\nItem Level: 79\nImplicits: 0\n100% of Fire Damage Converted to Cold Damage\n"
                                    "+29% to Fire Resistance\nCold Damage from Hits also Contributes to Flammability and Ignite Magnitudes\n"}
LEGACY = [("Enduring Legacy", 18), ("War Banner", 18), ("Defiance Banner", 18)]
CONTA = ("Enduring Legacy 18 (enduring_legacy_aura_effect -52%): War Banner 18 dá 25% more Attack Damage, 25% Attack Speed e 50% Accuracy × 0,48 = "
         "12, 12 e 24; Defiance Banner 18 dá 30% more Armour e Evasion e 30% Movement Speed × 0,48 = 14 (truncado)")


def cases() -> list[dict]:
    you = ["12% more Attack Damage", "12% increased Attack Speed", "24% increased Accuracy Rating", "14% more Armour", "14% more Evasion Rating",
           "14% increased Movement Speed"]
    minions = ["Minions deal 12% more Damage", "Minions have 12% increased Attack Speed", "Minions have 24% increased Accuracy Rating"]
    armour = {"slot": "Body Armour", "text": "Rarity: Normal\nLamellar Mail\nItem Level: 80\n"}
    out = [
        {"name": "fora-enduring-legacy-jogador", "nota": CONTA + "; no jogador, com Boneshatter",
         "build": build("Warrior", 70, gems([("Boneshatter", 8)], LEGACY), [SPIRIT], ["+300 to Spirit", *you], items=[MACE, armour]),
         "fields": DAMAGE + ["Armour", "Evasion", "MovementSpeedMod"], "minion_fields": []},
        {"name": "fora-enduring-legacy-minion", "nota": CONTA + "; a mesma aura no Skeletal Warrior 14 (aliado por perto)",
         "build": build("Witch", 70, gems([("Skeletal Warrior", 14)], LEGACY), [SPIRIT], ["+300 to Spirit", *minions]),
         "fields": ["Life"], "minion_fields": ["Life"] + DAMAGE},
        {"name": "fora-blueflame-ignite", "nota": "Blueflame Bracers com Fireball: 'Cold Damage from Hits also Contributes to Flammability and Ignite "
         "Magnitudes'. O PoB recebe 'Your Cold Damage can Ignite' (a mesma flag ColdCanIgnite)",
         "build": build("Witch", 70, gems([("Fireball", 14)]), None, ["Your Cold Damage can Ignite"], items=[GLOVES]),
         "fields": DAMAGE + ["IgniteChance", "IgniteDPS", "IgniteDuration", "FreezeBuildupAvg", "TotalDotDPS", "WithIgniteDPS", "CombinedDPS", "CombinedAvg"], "minion_fields": []},
        {"name": "fora-blueflame-sem-a-linha", "nota": "Controle: as mesmas luvas sem a linha do Ignite; o hit virou Cold e não dá Ignite",
         "build": build("Witch", 70, gems([("Fireball", 14)]), items=[{**GLOVES, "text": GLOVES["text"].rsplit("Cold Damage from", 1)[0]}]),
         "fields": DAMAGE + ["CombinedDPS"], "minion_fields": []},
    ]
    link = [("Holyflame Link", 18), ("Fire Mastery", 1)]
    out.append({
        "name": "fora-holyflame-link", "nota": "Holyflame Link 18 + Fire Mastery (nível 19: 46 a 64) + 2% da Life do jogador (floor), linkedToMinion, no "
        "Skeletal Warrior 14. Life travada em 3361 (a do painel de 2026-12-24): 2% = 67, então 113 a 131",
        "build": build("Witch", 70, gems([("Skeletal Warrior", 14)], link),
                       [{"stat": "Life", "kind": "override", "value": 3361, "source": "Custom"}],
                       ["Minions deal 113 to 131 additional Attack Fire Damage"]),
        "fields": [], "minion_fields": ["Life"] + DAMAGE})
    out[-1]["build"]["config"]["linkedToMinion"] = True
    return out


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    path = CALC / "oracle" / "cases" / "53-regras-fora-do-pob.json"
    out = cases()
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{path.name}: {len(out)} casos")
