"""Gera os casos de gabarito da parte Ataque 3 (`oracle/cases/46-ataque3-*.json`).

Uso: python calc/tools/offence/make_ataque3_cases.py [texto do nome]
Os campos de primeiro nível são medidos pelo `oracle/parity.py`. Os campos por mão (`MainHand.X`, `OffHand.X`) e o
Full DPS não chegam ao `parity.py` (tabelas dentro da saída do PoB; `includeInFullDPS` é atributo do grupo no XML):
este script os mede no PoB (`ataque3.measure`) e grava em `esperado`, com a origem dita em `nota`.
Com um texto, só os casos cujo nome o contém são medidos de novo; os outros ficam como estão no arquivo.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ataque3

CASES = ataque3.CALC / "oracle" / "cases"
NORMAL = {"enemyIsBoss": "None"}
ORIGEM = " | `esperado` medido no PoB 0.27.0 por tools/offence/make_ataque3_cases.py (tabelas MainHand/OffHand e Full DPS, que o parity.py não lê)"

HAND_SCALARS = ["Accuracy", "AccuracyHitChance", "HitChance", "Speed", "Time", "PreEffectiveCritChance", "PreBifurcateCritChance",
                "CritChance", "CritMultiplier", "CritEffect", "DpsMultiplier", "AverageHit", "AverageDamage", "TotalDPS",
                "TotalMin", "TotalMax"]
TYPES = ["Physical", "Lightning", "Cold", "Fire", "Chaos"]
PER_TYPE = ["MinBase", "MaxBase", "Min", "Max", "HitAverage", "CritMin", "CritMax", "CritAverage", "EffMult",
            "StoredHitMin", "StoredHitMax", "StoredCritMin", "StoredCritMax"]
HAND_FIELDS = HAND_SCALARS + [t + f for t in TYPES for f in PER_TYPE]
HIT = ["Speed", "HitChance", "CritChance", "CritMultiplier", "AverageDamage", "TotalDPS", "CombinedDPS"]


def white(base, slot="Weapon 1"):
    return {"slot": slot, "text": f"Rarity: Normal\n{base}\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 60\n"}


def rare(name, base, lines, slot="Weapon 1"):
    return {"slot": slot, "text": f"Rarity: Rare\n{name}\n{base}\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 70\n--------\n"
            + "\n".join(lines) + "\n"}


def case(name, nota, cls, level, groups, fields, items=(), config=None, part=1, group=1, mods=None, ascendancy=None,
         hands=False, full_dps=None, extra=None):
    cfg = dict(NORMAL, enemyLevel=level)
    cfg.update(config or {})
    build = {"class": cls, "level": level, "items": list(items),
             "skills": [{"gems": [{"name": n, "level": l, "quality": q[0] if q else 0} for n, l, *q in gems]} for gems in groups],
             "main": {"group": group, "part": part}, "config": cfg}
    if ascendancy:
        build["ascendancy"] = ascendancy
    if mods:
        build["mods"] = mods
    if full_dps:
        build["full_dps"] = [{"group": g, "count": n} for g, n in full_dps]
    out = {"name": name, "nota": nota, "build": build, "fields": list(fields)}
    out["_hands"] = hands
    out["_extra"] = list(extra or [])
    return out


CLUB, HAMMER, SWORD, SHIELD = "Wooden Club", "Smithing Hammer", "Shortsword", "Splintered Tower Shield"

maos = [
    case("a3-maos-boneshatter-duas-macas", "Boneshatter nível 8 com Wooden Club e Smithing Hammer brancos 20% (a skill bate com as duas a cada uso: doubleHitsWhenDualWielding); inimigo normal nível 30",
         "Warrior", 30, [[("Boneshatter", 8)]], HIT, items=[white(CLUB), white(HAMMER, "Weapon 2")], hands=True),
    case("a3-maos-armour-breaker-alternando", "Armour Breaker nível 8 alternando Wooden Club e Smithing Hammer brancos 20%; inimigo normal nível 30",
         "Warrior", 30, [[("Armour Breaker", 8)]], HIT, items=[white(CLUB), white(HAMMER, "Weapon 2")], hands=True),
    case("a3-maos-so-principal", "Boneshatter nível 8 só com Wooden Club branco 20%: só a tabela MainHand existe; inimigo normal nível 30",
         "Warrior", 30, [[("Boneshatter", 8)]], HIT, items=[white(CLUB)], hands=True),
    case("a3-maos-escudo-so-secundaria", "Shield Wall nível 9 (shieldAttack: só a tabela OffHand; velocidade pelo attackTime da skill), Wooden Club e Splintered Tower Shield brancos 20%; inimigo normal nível 33",
         "Warrior", 33, [[("Shield Wall", 9)]], HIT, items=[white(CLUB), white(SHIELD, "Weapon 2")], hands=True),
    case("a3-maos-raras-diferentes", "Boneshatter nível 10 com duas maças raras diferentes (dano elemental, accuracy, crítico e velocidade locais em cada mão); inimigo Pinnacle padrão",
         "Warrior", 45, [[("Boneshatter", 10)]], HIT,
         items=[rare("Doom Bane", "Wooden Club", ["60% increased Physical Damage", "Adds 5 to 9 Fire Damage", "+1.2% to Critical Hit Chance", "+120 to Accuracy Rating"]),
                rare("Grim Knell", "Smithing Hammer", ["Adds 4 to 11 Physical Damage", "Adds 1 to 30 Lightning Damage", "14% increased Attack Speed"], "Weapon 2")],
         config={"enemyIsBoss": "Pinnacle", "enemyLevel": None}, hands=True),
    case("a3-maos-arco", "Lightning Arrow nível 8, Crude Bow branco 20% (projétil, só MainHand); inimigo normal nível 30",
         "Ranger", 30, [[("Lightning Arrow", 8)]], HIT, items=[white("Crude Bow")], hands=True),
    case("a3-maos-critico-de-base-das-armas", "Armour Breaker nível 8 com duas maças brancas e 'Base Critical Hit Chance for Attacks with Weapons is 8%' (WeaponBaseCritChance troca o crítico de base das duas mãos); inimigo normal nível 30",
         "Warrior", 30, [[("Armour Breaker", 8)]], HIT, items=[white(CLUB), white(HAMMER, "Weapon 2")],
         config={"customMods": "Base Critical Hit Chance for Attacks with Weapons is 8%"},
         mods=[{"stat": "WeaponBaseCritChance", "kind": "override", "value": 8, "source": "Custom"}], hands=True),
    case("a3-maos-critico-de-base-desarmado", "Crackling Palm nível 5 desarmado com 'Base Critical Hit Chance for Attacks with Weapons is 8%': o desarmado (tipo None) não troca o crítico de base; inimigo normal nível 25",
         "Monk", 25, [[("Crackling Palm", 5)]], HIT,
         config={"customMods": "Base Critical Hit Chance for Attacks with Weapons is 8%"},
         mods=[{"stat": "WeaponBaseCritChance", "kind": "override", "value": 8, "source": "Custom"}], hands=True),
    case("a3-maos-accuracy-da-principal", "Haemorrhage nível 8 com duas Shortsword raras (accuracy local só na principal) e 'Off Hand Accuracy is equal to Main Hand Accuracy while wielding a Sword'; inimigo normal nível 30",
         "Duelist", 30, [[("Haemorrhage", 8)]], HIT,
         items=[rare("Doom Edge", SWORD, ["+150 to Accuracy Rating", "Adds 3 to 6 Physical Damage"]),
                rare("Grim Edge", SWORD, ["Adds 2 to 5 Cold Damage"], "Weapon 2")],
         config={"customMods": "Off Hand Accuracy is equal to Main Hand Accuracy while wielding a Sword"},
         mods=[{"stat": "Condition:OffHandAccuracyIsMainHandAccuracy", "kind": "flag", "value": 1, "source": "Custom", "when": [{"flag": "UsingSword"}]}],
         hands=True),
    case("a3-maos-accuracy-sem-a-regra", "O mesmo de a3-maos-accuracy-da-principal sem a linha: a secundária usa a própria accuracy; inimigo normal nível 30",
         "Duelist", 30, [[("Haemorrhage", 8)]], HIT,
         items=[rare("Doom Edge", SWORD, ["+150 to Accuracy Rating", "Adds 3 to 6 Physical Damage"]),
                rare("Grim Edge", SWORD, ["Adds 2 to 5 Cold Damage"], "Weapon 2")], hands=True),
]

FULL = ["FullDPS", "FullDotDPS"]
fulldps = [
    case("a3-full-um-grupo", "Full DPS com um grupo marcado (Arc nível 8), contagem 1: FullDPS = TotalDPS + maior dano ao longo do tempo; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT, full_dps=[(1, 1)], extra=FULL),
    case("a3-full-contagem-3", "Full DPS com Arc nível 8 marcado, contagem 3 (groupCount); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT, full_dps=[(1, 3)], extra=FULL),
    case("a3-full-dois-grupos", "Full DPS com Arc nível 8 (principal) e Fireball nível 8 marcados: soma dos TotalDPS e o maior Ignite; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)], [("Fireball", 8)]], HIT, full_dps=[(1, 1), (2, 1)], extra=FULL),
    case("a3-full-so-o-segundo", "Full DPS só com o segundo grupo (Fireball nível 8) marcado; a skill principal é Arc e não entra; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)], [("Fireball", 8)]], HIT, full_dps=[(2, 2)], extra=FULL),
    case("a3-full-ataque-e-dot", "Full DPS com Boneshatter nível 8 (duas maças, contagem 2) e Contagion nível 8 (dano ao longo do tempo da skill: Full DoT DPS); inimigo normal nível 30",
         "Warrior", 30, [[("Boneshatter", 8)], [("Contagion", 8)]], HIT, items=[white(CLUB), white(HAMMER, "Weapon 2")],
         full_dps=[(1, 2), (2, 1)], extra=FULL),
    case("a3-full-culling", "Full DPS com Killing Palm nível 5 (Wrapped Quarterstaff branco 20%; Culling Strike: Full Culling DPS sobre o total) e Arc nível 5; chefe nível 25",
         "Monk", 25, [[("Killing Palm", 5)], [("Arc", 5)]], HIT + ["CullMultiplier"], items=[white("Wrapped Quarterstaff")],
         config={"enemyIsBoss": "Boss"}, full_dps=[(1, 1), (2, 1)], extra=FULL),
    case("a3-full-nenhum-grupo", "Nenhum grupo marcado para o Full DPS: o PoB escreve FullDPS = 0; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + FULL),
]

GEM = ["GemLevel"]
DMGF = ["AverageHit", "FireMin", "FireMax", "LightningMin", "LightningMax", "ColdMin", "ColdMax", "ManaCost"]
nivel = [
    case("a3-nivel-fire-mastery-em-fireball", "Fireball nível 8 com Fire Mastery (+1 ao nível de skills de fogo apoiadas): GemLevel 9 e o dano do nível 9; inimigo normal nível 30",
         "Sorceress", 30, [[("Fireball", 8), ("Fire Mastery", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-fire-mastery-em-arc", "Arc nível 8 com Fire Mastery: a gem não tem a tag de fogo, o nível não muda (o support é aceito e conta custo); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8), ("Fire Mastery", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-lightning-mastery-em-arc", "Arc nível 8 com Lightning Mastery: GemLevel 9; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8), ("Lightning Mastery", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-sem-support", "Arc nível 8 sem support: GemLevel 8; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + GEM + DMGF),
    case("a3-nivel-cold-mastery-com-outro-support", "Frostbolt nível 10 com Cold Mastery e Controlled Destruction; inimigo normal nível 40",
         "Sorceress", 40, [[("Frostbolt", 10), ("Cold Mastery", 1), ("Controlled Destruction", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-physical-mastery-em-ataque", "Boneshatter nível 8 com Physical Mastery, Wooden Club branco 20%: a gem Boneshatter não tem a tag Physical, o nível fica 8; inimigo normal nível 30",
         "Warrior", 30, [[("Boneshatter", 8), ("Physical Mastery", 1)]], HIT + GEM, items=[white(CLUB)], hands=True),
    case("a3-nivel-uhtred-exodus-sozinho", "Arc nível 8 só com Uhtred's Exodus (+3 ao nível sem outros supports); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8), ("Uhtred's Exodus", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-uhtred-exodus-com-outro", "Arc nível 8 com Uhtred's Exodus e Controlled Destruction: com outro support o Exodus não dá nível; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8), ("Uhtred's Exodus", 1), ("Controlled Destruction", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-uhtred-omen-com-um-outro", "Arc nível 8 com Uhtred's Omen e Controlled Destruction (+2 ao nível com exatamente um outro support); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8), ("Uhtred's Omen", 1), ("Controlled Destruction", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-uhtred-augury-com-dois-outros", "Arc nível 8 com Uhtred's Augury, Controlled Destruction e Lightning Mastery (+2 com dois outros supports, +1 do Mastery); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8), ("Uhtred's Augury", 1), ("Controlled Destruction", 1), ("Lightning Mastery", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-duas-masteries-fica-a-ultima", "Fireball nível 8 com Fire Mastery e depois Lightning Mastery: dois supports da mesma família (Mastery), fica o último do grupo, que não serve em Fireball; nível 8; inimigo normal nível 30",
         "Sorceress", 30, [[("Fireball", 8), ("Fire Mastery", 1), ("Lightning Mastery", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-duas-masteries-fire-por-ultimo", "Fireball nível 8 com Lightning Mastery e depois Fire Mastery: fica a Fire Mastery; nível 9; inimigo normal nível 30",
         "Sorceress", 30, [[("Fireball", 8), ("Lightning Mastery", 1), ("Fire Mastery", 1)]], HIT + GEM + DMGF),
    case("a3-nivel-crossbow-municao-e-tiro", "Explosive Shot nível 20 com Fire Mastery, Makeshift Crossbow branco 20%: a gem tem dois efeitos (munição e tiro) e o support que apoia um deles dá nível à gem; inimigo normal nível 80",
         "Mercenary", 80, [[("Explosive Shot", 20), ("Fire Mastery", 1)]], GEM, items=[white("Makeshift Crossbow")]),
    case("a3-nivel-minion-duas-masteries", "Skeletal Arsonist nível 20 com Minion Mastery e Fire Mastery (mesma família: só +1); inimigo normal nível 80",
         "Witch", 80, [[("Skeletal Arsonist", 20), ("Minion Mastery", 1), ("Fire Mastery", 1)]], GEM),
    case("a3-nivel-diallas-desire", "Fireball nível 8 qualidade 0 com Dialla's Desire (+1 ao nível e +5% de qualidade da skill apoiada); inimigo normal nível 30",
         "Sorceress", 30, [[("Fireball", 8), ("Dialla's Desire", 1)]], HIT + GEM + DMGF),
]

AIL = ["CurrentShock", "MaximumShock", "CurrentChill", "MaximumChill"]
TEMPO = ["enemySkillTime"]
choque = [
    case("a3-choque-config-padrao", "Arc nível 8, inimigo marcado como Shocked na config sem efeito digitado: Shock de base (20% de dano recebido); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF, config={"conditionEnemyShocked": True}),
    case("a3-choque-config-efeito-35", "Arc nível 8, inimigo Shocked com efeito 35 na config; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF, config={"conditionEnemyShocked": True, "conditionShockEffect": 35}),
    case("a3-choque-config-efeito-abaixo-da-base", "Arc nível 8, inimigo Shocked com efeito 10 na config: vale o maior (a base de 20); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF, config={"conditionEnemyShocked": True, "conditionShockEffect": 10}),
    case("a3-choque-config-efeito-acima-do-teto", "Arc nível 8, inimigo Shocked com efeito 150 na config: preso ao máximo (100); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF, config={"conditionEnemyShocked": True, "conditionShockEffect": 150}),
    case("a3-choque-magnitude-da-skill", "Arc nível 8 com '30% increased Magnitude of Shock you inflict', inimigo Shocked sem efeito digitado: a base de 20 leva a magnitude da skill; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF,
         config={"conditionEnemyShocked": True, "customMods": "30% increased Magnitude of Shock you inflict"},
         mods=[{"stat": "EnemyShockMagnitude", "kind": "inc", "value": 30, "source": "Custom"}]),
    case("a3-choque-em-ataque", "Boneshatter nível 8, Wooden Club branco 20%, inimigo Shocked com efeito 40; inimigo normal nível 30",
         "Warrior", 30, [[("Boneshatter", 8)]], HIT + AIL, items=[white(CLUB)], config={"conditionEnemyShocked": True, "conditionShockEffect": 40}, hands=True),
    case("a3-choque-pinnacle", "Arc nível 12, inimigo Pinnacle padrão marcado como Shocked com efeito 25",
         "Sorceress", 60, [[("Arc", 12)]], HIT + AIL + DMGF, config={"enemyIsBoss": "Pinnacle", "enemyLevel": None, "conditionEnemyShocked": True, "conditionShockEffect": 25}),
    case("a3-chill-config-padrao", "Frostbolt nível 8, inimigo marcado como Chilled na config sem efeito digitado: a base de 30 leva a magnitude de Chill da própria Frostbolt e bate no teto de 50; inimigo normal nível 30",
         "Sorceress", 30, [[("Frostbolt", 8)]], HIT + AIL + DMGF + TEMPO, config={"conditionEnemyChilled": True}),
    case("a3-chill-config-efeito-45", "Frostbolt nível 8, inimigo Chilled com efeito 45 na config (a base com a magnitude da skill ainda é maior); inimigo normal nível 30",
         "Sorceress", 30, [[("Frostbolt", 8)]], HIT + AIL + DMGF + TEMPO, config={"conditionEnemyChilled": True, "conditionEnemyChilledEffect": 45}),
    case("a3-chill-arc-base-30", "Arc nível 8, inimigo Chilled sem efeito digitado: Chill de base 30, a ação do inimigo fica 30% mais lenta (enemySkillTime); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF + TEMPO, config={"conditionEnemyChilled": True}),
    case("a3-chill-arc-efeito-40", "Arc nível 8, inimigo Chilled com efeito 40; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF + TEMPO, config={"conditionEnemyChilled": True, "conditionEnemyChilledEffect": 40}),
    case("a3-chill-maximo-35", "Arc nível 8 com 'Your Chills can Slow targets by up to a maximum of 35%', inimigo Chilled com efeito 45: preso a 35; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + TEMPO,
         config={"conditionEnemyChilled": True, "conditionEnemyChilledEffect": 45, "customMods": "Your Chills can Slow targets by up to a maximum of 35%"},
         mods=[{"stat": "ChillMax", "kind": "override", "value": 35, "source": "Custom"}]),
    case("a3-chill-dano-recebido", "Arc nível 8 com 'Enemies Chilled by your Hits increase damage taken by Chill Magnitude', inimigo Chilled com efeito 40: o Chill também vira dano recebido; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF + TEMPO,
         config={"conditionEnemyChilled": True, "conditionEnemyChilledEffect": 40, "customMods": "Enemies Chilled by your Hits increase damage taken by Chill Magnitude"},
         mods=[{"stat": "ChillEffectIncDamageTaken", "kind": "flag", "value": 1, "source": "Custom"}]),
    case("a3-chill-dois-chills", "Arc nível 8 com 'Targets can be affected by two of your Chills at the same time', inimigo Chilled com 2 Chill Stacks: CurrentChill dobra e, como no PoB sem detalhamento, a lentidão não entra no inimigo; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + TEMPO,
         config={"conditionEnemyChilled": True, "ChillStacks": 2, "customMods": "Targets can be affected by two of your Chills at the same time"},
         mods=[{"stat": "ChillCanStack", "kind": "flag", "value": 1, "source": "Custom"}, {"stat": "ChillStacksMax", "kind": "override", "value": 2, "source": "Custom"}]),
    case("a3-choque-dois-shocks", "Arc nível 8 com 'Targets can be affected by two of your Shocks at the same time', inimigo Shocked com 2 Shock Stacks; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF + ["ShockStackCount"],
         config={"conditionEnemyShocked": True, "ShockStacks": 2, "customMods": "Targets can be affected by two of your Shocks at the same time"},
         mods=[{"stat": "ShockCanStack", "kind": "flag", "value": 1, "source": "Custom"}, {"stat": "ShockStacksMax", "kind": "override", "value": 2, "source": "Custom"}]),
    case("a3-choque-tres-stacks-teto-2", "O mesmo com 3 Shock Stacks na config: contam 2 (ShockStacksMax); inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF + ["ShockStackCount"],
         config={"conditionEnemyShocked": True, "ShockStacks": 3, "customMods": "Targets can be affected by two of your Shocks at the same time"},
         mods=[{"stat": "ShockCanStack", "kind": "flag", "value": 1, "source": "Custom"}, {"stat": "ShockStacksMax", "kind": "override", "value": 2, "source": "Custom"}]),
    case("a3-choque-maximo-50", "Arc nível 8 com 'Maximum Effect of Shock is 50% increased Damage taken', inimigo Shocked com efeito 80: preso a 50; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF,
         config={"conditionEnemyShocked": True, "conditionShockEffect": 80, "customMods": "Maximum Effect of Shock is 50% increased Damage taken"},
         mods=[{"stat": "ShockMax", "kind": "override", "value": 50, "source": "Custom"}]),
    case("a3-choque-maximo-mais-20", "Arc nível 8 com '+20% to Maximum Effect of Shock', inimigo Shocked com efeito 150: preso a 120; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF,
         config={"conditionEnemyShocked": True, "conditionShockEffect": 150, "customMods": "+20% to Maximum Effect of Shock"},
         mods=[{"stat": "ShockMax", "kind": "base", "value": 20, "source": "Custom"}]),
    case("a3-choque-minimo-45", "Arc nível 8 com 'Shocks from your Hits always increase Damage taken by at least 45%', inimigo Shocked sem efeito digitado: o mínimo leva a magnitude da skill; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF,
         config={"conditionEnemyShocked": True, "customMods": "Shocks from your Hits always increase Damage taken by at least 45%"},
         mods=[{"stat": "ShockMinimum", "kind": "base", "value": 45, "source": "Custom"}]),
    case("a3-choque-minimo-sem-shocked", "Arc nível 8 com 'Shocks from your Hits always increase Damage taken by at least 45%' sem marcar Shocked: o CurrentShock sobe, mas o inimigo não está Shocked e o dano não muda; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF,
         config={"customMods": "Shocks from your Hits always increase Damage taken by at least 45%"},
         mods=[{"stat": "ShockMinimum", "kind": "base", "value": 45, "source": "Custom"}]),
    case("a3-chill-e-choque-juntos", "Arc nível 8, inimigo Shocked (efeito 30) e Chilled (efeito 40) na config; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF + TEMPO,
         config={"conditionEnemyShocked": True, "conditionShockEffect": 30, "conditionEnemyChilled": True, "conditionEnemyChilledEffect": 40}),
    case("a3-sem-choque-nem-chill", "Arc nível 8 sem marcar Shocked nem Chilled: CurrentShock e CurrentChill em 0; inimigo normal nível 30",
         "Sorceress", 30, [[("Arc", 8)]], HIT + AIL + DMGF),
]

FILES = {"46-ataque3-maos.json": maos, "46-ataque3-fulldps.json": fulldps, "46-ataque3-nivel-de-gem.json": nivel,
         "46-ataque3-choque-chill.json": choque}


def main():
    only = sys.argv[1].lower() if len(sys.argv) > 1 else None
    lab = None
    for file, cases in FILES.items():
        path = CASES / file
        old = {c["name"]: c for c in json.loads(path.read_text(encoding="utf-8"))} if path.exists() else {}
        out = []
        for c in cases:
            hands, extra = c.pop("_hands"), c.pop("_extra")
            # `enemyLevel: None` = deixar o padrão do PoB para o tipo de inimigo.
            c["build"]["config"] = {k: v for k, v in c["build"]["config"].items() if v is not None}
            keep = old.get(c["name"])
            if (hands or extra) and only and only not in c["name"].lower() and keep and keep.get("build") == c["build"]:
                out.append(keep)
                continue
            if hands or extra:
                if lab is None:
                    lab = ataque3.lab_class()()
                got = ataque3.measure(lab, c["build"], extra)
                wanted = list(extra)
                if hands:
                    wanted += [f"{h}.{f}" for h in ("MainHand", "OffHand") for f in HAND_FIELDS if f"{h}.{f}" in got]
                c["esperado"] = {k: got[k] for k in wanted if isinstance(got.get(k), (int, float))}
                c["fields"] += [k for k in wanted if k in c["esperado"] and k not in c["fields"]]
                c["nota"] += ORIGEM
                print(f"{c['name']}: {len(c['esperado'])} campos medidos")
            out.append(c)
        path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"{file}: {len(out)} casos")
    if lab is not None:
        lab.close()


if __name__ == "__main__":
    main()
