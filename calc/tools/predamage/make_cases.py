"""Gera os casos de gabarito dos `preDamageFunc` (`oracle/cases/42-ataque3-predamage.json`).

Uso: python calc/tools/predamage/make_cases.py
Cada caso: build mínima (classe, nível 40, arma branca com 20% de qualidade, gem nível 10), inimigo normal nível 40.
Os valores do PoB são medidos pelo `oracle/parity.py`; `tools/predamage/compare.py` mostra todos os campos.
"""
import json
from pathlib import Path

CASES = Path(__file__).resolve().parents[2] / "oracle" / "cases"


def weapon(base, slot="Weapon 1"):
    return {"slot": slot, "text": f"Rarity: Normal\n{base}\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}


def case(name, nota, cls, gems, fields, items=(), config=None, part=1, ascendancy=None, passives=None, level=40):
    cfg = {"enemyIsBoss": "None", "enemyLevel": level}
    cfg.update(config or {})
    build = {"class": cls, "level": level, "items": [weapon(i) if isinstance(i, str) else i for i in items],
             "skills": [{"gems": [{"name": n, "level": l, "quality": 0} for n, l in gems]}],
             "main": {"group": 1, "part": part}, "config": cfg}
    if ascendancy:
        build["ascendancy"] = ascendancy
    if passives:
        build["passives"] = passives
    return {"name": "a3-pre-" + name, "nota": nota + "; inimigo normal nível 40", "build": build, "fields": fields}


HIT = ["Speed", "HitChance", "CritChance", "CritMultiplier", "AverageDamage", "TotalDPS", "TotalDotDPS", "CombinedDPS", "CombinedAvg"]
COST = ["ManaCost", "LifeCost"]
RATE = ["HitSpeed", "HitTime"]
CHANNEL = ["ChannelTime"]
BURST = ["AverageBurstHits", "AverageBurstDamage"]
BOW, STAFF, MACE, XBOW, SWORD, GREATSWORD = "Crude Bow", "Gothic Quarterstaff", "Felled Greatclub", "Makeshift Crossbow", "Shortsword", "Corroded Longsword"

cases = [
    case("flameblast", "Flameblast nível 10 (preDamageFunc: tempos de hit e de canal = Multiplier:FlameblastStage; 1 estágio, o padrão do PoB)",
         "Sorceress", [("Flameblast", 10)], HIT + RATE + CHANNEL + COST),
    case("flameblast-support", "Flameblast nível 10 com Controlled Destruction",
         "Sorceress", [("Flameblast", 10), ("Controlled Destruction", 1)], HIT + RATE + CHANNEL + COST),
    case("detonating-arrow", "Detonating Arrow nível 10, Crude Bow branco 20% (tempos = Multiplier:DetonatingArrowStage)",
         "Ranger", [("Detonating Arrow", 10)], HIT + RATE + CHANNEL + COST, items=[BOW]),
    case("detonating-arrow-explosao", "Detonating Arrow nível 10, statSet 2 (Explosion), Crude Bow branco 20%",
         "Ranger", [("Detonating Arrow", 10)], HIT + RATE + CHANNEL + COST, items=[BOW], part=2),
    case("supercharged-slam", "Supercharged Slam nível 10, Felled Greatclub branco 20% (tempos = Multiplier:SuperchargedSlamStage)",
         "Warrior", [("Supercharged Slam", 10)], HIT + RATE + CHANNEL + COST, items=[MACE]),
    case("supercharged-slam-aftershock", "Supercharged Slam nível 10, statSet 2 (Aftershock), Felled Greatclub branco 20%",
         "Warrior", [("Supercharged Slam", 10)], HIT + RATE + CHANNEL + COST, items=[MACE], part=2),
    # Plasma Blast: sem caso. A gem concede o efeito de munição e o do disparo; o motor mede o de munição e não soma a
    # recarga da besta ao tempo de uso (PoB: Time 3,425 = 2,625 + 0,8). A skill fica fora do registro.
    case("bonestorm", "Bonestorm nível 10 (tempos = ceil(estágios / ProjectileCount), dpsMultiplier = estágios)",
         "Witch", [("Bonestorm", 10)], HIT + RATE + CHANNEL + COST + ["DpsMultiplier"]),
    case("flicker-strike", "Flicker Strike nível 10, Gothic Quarterstaff branco 20%, sem Power Charges (1 golpe)",
         "Monk", [("Flicker Strike", 10)], HIT + BURST + COST, items=[STAFF]),
    case("flicker-strike-cargas", "Flicker Strike nível 10, Gothic Quarterstaff branco 20%, usePowerCharges (golpes extras por carga com more de velocidade na média)",
         "Monk", [("Flicker Strike", 10)], HIT + BURST + COST, items=[STAFF], config={"usePowerCharges": True}),
    case("eviscerate", "Eviscerate nível 10, Shortsword branca 20%, sem Frenzy Charges",
         "Duelist", [("Eviscerate", 10)], HIT + COST, items=[SWORD]),
    case("eviscerate-cargas", "Eviscerate nível 10, Shortsword branca 20%, useFrenzyCharges (golpes por carga: more de velocidade e de dano na média)",
         "Duelist", [("Eviscerate", 10)], HIT + BURST + COST, items=[SWORD], config={"useFrenzyCharges": True}),
    case("perforate", "Perforate nível 10, Shortsword branca 20%, statSet 1 (Strikes)",
         "Duelist", [("Perforate", 10)], HIT + COST, items=[SWORD]),
    case("perforate-broca", "Perforate nível 10, Shortsword branca 20%, statSet 2 (Drill: averageBurstHits = floor(0,8 / intervalo) + 1)",
         "Duelist", [("Perforate", 10)], HIT + RATE + BURST + COST, items=[SWORD], part=2),
    case("infernal-step", "Infernal Step nível 10, Corroded Longsword branca 20% (2 golpes de base; o segundo com more de velocidade)",
         "Duelist", [("Infernal Step", 10)], HIT + BURST + COST, items=[GREATSWORD]),
    case("temper-weapon", "Temper Weapon nível 10, Felled Greatclub branco 20% (canal = Multiplier:TemperWeaponStage; a skill não dá dano)",
         "Warrior", [("Temper Weapon", 10)], ["Speed", "ChannelTime", "CombinedDPS"] + COST, items=[MACE]),
]

if __name__ == "__main__":
    (CASES / "42-ataque3-predamage.json").write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(len(cases), "casos")
