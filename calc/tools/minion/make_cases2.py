"""Monta oracle/cases/51-minion2-pob.json: os casos da parte Minions 2 que têm o PoB 0.27.0 como gabarito.

Uso: python calc/tools/minion/make_cases2.py

Cada caso é uma build mínima (sem árvore, salvo quando o nó é o assunto) com um modificador por vez; o lado do PoB
recebe a mesma linha em `config.customMods`. A escolha de minion, de skill do minion e a contagem de gems vão em
`build.minions` / `build.spectres` / `build.beasts`, e `tools/minion/pob_minion.py` as escreve no XML do PoB.

`esperado` só entra onde o PoB não serve de gabarito, com a fonte na nota:
- quantidade de lobos do Wolf Pack: o PoB 0.27.0 não lê `skill_wolf_pack_size` ("Summons {0} Wolves", texto do jogo em
  Data/StatDescriptions) e mostra ActiveMinionLimit 0; o valor vem do stat da gem em gamedata/skills.json;
- PackTotalLife / PackTotalDPS: o PoB não tem o campo; é a quantidade conferida × o campo por minion conferido.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
DATA = CALC / "gamedata" / "1.0"

SPIRIT = {"stat": "Spirit", "kind": "base", "value": 300, "source": "Custom"}
BAT = "Metadata/Monsters/AscendancyBatMonster/AscendancyBat"
ARMADILLO = "Metadata/Monsters/ArmadilloDemon/ArmadilloDemon"

DEFENCE = ["Life", "EnergyShield", "Armour", "Evasion", "FireResist", "ColdResist", "LightningResist", "ChaosResist"]
DAMAGE = ["TotalDPS", "AverageDamage", "Speed", "CritChance", "CritMultiplier", "HitChance"]
AILMENTS = ["BleedChance", "BleedDPS", "PoisonChance", "PoisonDPS", "IgniteChance", "IgniteDPS", "TotalDot", "TotalDotDPS", "WithBleedDPS",
            "WithPoisonDPS", "WithIgniteDPS", "CombinedDPS", "CombinedAvg"]
SPIRIT_FIELDS = ["Spirit", "SpiritReserved", "SpiritUnreserved"]


def minion_mod(stat: str, kind: str, value: float, when: list | None = None) -> dict:
    m = {"stat": stat, "kind": kind, "value": value, "source": "Custom", "target": "minion"}
    if when:
        m["when"] = when
    return m


def gems(*names_levels) -> list[dict]:
    return [{"gems": [{"name": n, "level": l} for n, l in group]} for group in names_levels]


def build(cls: str, level: int, skills: list[dict], mods: list[dict] | None = None, lines: list[str] | None = None, **extra) -> dict:
    b = {"class": cls, "level": level, "skills": skills}
    if mods:
        b["mods"] = mods
    if lines:
        b["config"] = {"customMods": "\n".join(lines)}
    b.update(extra)
    return b


def wolf_count(gem_level: int) -> float:
    """`skill_wolf_pack_size` da gem Wolf Pack no nível dado (gamedata/skills.json, vindo do PoB Data/Skills)."""
    skills = json.loads((DATA / "skills.json").read_text(encoding="utf-8"))["skills"]
    for skill in skills.values():
        for stat_set in skill["stat_sets"]:
            if "skill_wolf_pack_size" in stat_set["stats"]:
                row = next(l for l in stat_set["levels"] if l["level"] == gem_level)
                return row["values"][stat_set["stats"].index("skill_wolf_pack_size")]
            for c in stat_set["constant_stats"]:
                if c["id"] == "skill_wolf_pack_size":
                    return c["value"]
    raise SystemExit("skill_wolf_pack_size fora de skills.json")


def cases() -> list[dict]:
    out = []

    def case(name: str, nota: str, b: dict, fields: list[str], minion_fields: list[str], esperado: dict | None = None) -> None:
        c = {"name": "minion2-" + name, "nota": nota, "build": b, "fields": fields, "minion_fields": minion_fields}
        if esperado:
            c["esperado"] = esperado
        out.append(c)

    # A1/A2. Supports da skill que invoca, e todas as skills do minion com a escolhida do PoB.
    case("wolf-supports", "Wolf Pack 15 + Hulking Minions (Gigantic: 20% more Life e Damage, doActorMisc) + Minion Mastery (+1 nível da gem, "
         "SupportedGemProperty) + Heavy Swing (support de ataque aceito pelos tipos do minion, createMinionSkills)",
         build("Ranger", 70, gems([("Wolf Pack", 15), ("Hulking Minions", 1), ("Minion Mastery", 1), ("Heavy Swing", 1)])),
         ["Str"], DEFENCE + DAMAGE)
    case("wolf-skill-2", "Wolf Pack 15 com a segunda skill do lobo escolhida (skillMinionSkill = 2, WolfLeapAttackMinion): os campos do "
         "minion são os da skill escolhida, como minion.mainSkill do PoB",
         build("Ranger", 70, gems([("Wolf Pack", 15)]), minions=[{"group": 1, "gem": 1, "skill": 2}]), ["Str"], DAMAGE)
    case("storm-mage-skill-2", "Skeletal Storm Mage 16 com a segunda skill (DeathStormSkeletonStormMageMinion) escolhida",
         build("Witch", 70, gems([("Skeletal Storm Mage", 16)]), minions=[{"group": 1, "gem": 1, "skill": 2}]), ["Str"], DAMAGE)
    case("brute-skill-2", "Skeletal Brute 18 com a segunda skill (BoneshatterBruteMinion) escolhida",
         build("Witch", 70, gems([("Skeletal Brute", 18)]), minions=[{"group": 1, "gem": 1, "skill": 2}]), ["Str"], DAMAGE)
    case("wolf-main-hand", "Companions gain added Attack damage equal to 60% of your main hand Weapon's damage (CalcOffence.lua, "
         "GainMainHandDmgFromParent): dano da Blackfire Crossbow do dono, arredondado para cima por tipo",
         build("Ranger", 60, gems([("Wolf Pack", 13)]),
               [minion_mod("GainMainHandDmgFromParent", "flag", 1, [{"flag": "SummonSkillType:CreatesCompanion"}]),
                {"stat": "Multiplier:MainHandDamageToAllies", "kind": "base", "value": 60, "source": "Custom"}],
               ["Companions gain added Attack damage equal to 60% of your main hand Weapon's damage"],
               items=[{"slot": "Weapon 1", "text": "Rarity: NORMAL\nBlackfire Crossbow\nQuality: 20"}]),
         ["Str"], DAMAGE)

    # A3. Ailments do minion.
    case("wolf-ailments", "Wolf Pack 15 com chance de Poison e Bleed, ganho como Chaos e como Fire: os campos de ailment de calc_skill "
         "saem para o minion",
         build("Ranger", 70, gems([("Wolf Pack", 15)]),
               [minion_mod("PoisonChance", "base", 60), minion_mod("BleedChance", "base", 40), minion_mod("PhysicalDamageAsChaos", "base", 10),
                minion_mod("DamageGainAsFire", "base", 30)],
               ["Minions have 60% chance to Poison Enemies on Hit", "Minions have 40% chance to cause Bleeding on Hit",
                "Minions Gain 10% of Physical Damage as Chaos Damage", "Minions gain 30% of Damage as Extra Fire Damage"]),
         ["Str"], DAMAGE + AILMENTS)

    # A4. Buffs.
    case("aura-no-minion", "Purity of Fire 14 do dono chega ao Skeletal Warrior (aura do dono no minion, CalcPerform.lua)",
         build("Witch", 70, gems([("Skeletal Warrior", 14)], [("Purity of Fire", 14)]), [SPIRIT], ["+300 to Spirit"]),
         SPIRIT_FIELDS + ["FireResist"], ["FireResist", "ColdResist", "Life"])
    case("aura-efeito-no-minion", "50% increased effect of Non-Curse Auras from your Skills on your Minions: AuraEffectOnSelf do minion "
         "escala a aura do dono nele (env.minion.modDB:Sum(INC, skillCfg, BuffEffectOnSelf, AuraEffectOnSelf))",
         build("Witch", 70, gems([("Skeletal Warrior", 14)], [("Purity of Fire", 14)]),
               [SPIRIT, minion_mod("AuraEffectOnSelf", "inc", 50, [{"skill_type": "Aura"}, {"not": {"skill_type": "AppliesCurse"}}])],
               ["+300 to Spirit", "50% increased effect of Non-Curse Auras from your Skills on your Minions"]),
         SPIRIT_FIELDS + ["FireResist"], ["FireResist", "ColdResist", "Life"])
    case("presenca-aliados", "Allies in your Presence deal 30% increased Damage (ExtraAura do dono no minion)",
         build("Witch", 70, gems([("Skeletal Warrior", 14)]), [SPIRIT, minion_mod("Damage", "inc", 30)],
               ["+300 to Spirit", "Allies in your Presence deal 30% increased Damage"]),
         ["Str"], DAMAGE)
    case("pain-offering", "Pain Offering 14 (buffMinions) no Skeletal Warrior",
         build("Witch", 70, gems([("Skeletal Warrior", 14)], [("Pain Offering", 14)]), [SPIRIT], ["+300 to Spirit"]),
         ["Str"], DAMAGE)

    # A5. Espectro e Tame Beast escolhidos, reserva de Spirit, contagem de gems.
    case("spectre-escolhido", "Spectre gem 14 com dois espectros na biblioteca e o segundo (Antlion Charger) escolhido: tabela "
         "monster_damage, hiddenDamageFixup, reserva = spectreReservation do monstro (doActorLifeManaSpiritReservation)",
         build("Witch", 70, gems([("Spectre: {0}", 14)]), [SPIRIT], ["+300 to Spirit"], spectres=[BAT, ARMADILLO],
               minions=[{"group": 1, "gem": 1, "minion": ARMADILLO, "skill": 1}]),
         SPIRIT_FIELDS, DEFENCE + DAMAGE)
    case("companion-fera", "Companion gem 14 (Tame Beast) com a primeira fera da biblioteca: resistências de fera, reserva em % = "
         "companionReservation do monstro",
         build("Ranger", 70, gems([("Companion: {0}", 14)]), [SPIRIT], ["+300 to Spirit"], beasts=[ARMADILLO, BAT]),
         SPIRIT_FIELDS, DEFENCE + DAMAGE)
    case("warrior-3-gems", "Skeletal Warrior 14 com 3 cópias ativas da gem (count 3): reserva MultipleReservation × (cópias − "
         "MinionFreeSpiritCount)",
         build("Witch", 70, gems([("Skeletal Warrior", 14)]), [SPIRIT], ["+300 to Spirit"], minions=[{"group": 1, "gem": 1, "count": 3}]),
         SPIRIT_FIELDS, ["Life"])

    # A6. Inerentes de Heavy Stun e as linhas que estavam "fora".
    case("stun-inerentes", "Wolf Pack 15: inerentes de Heavy Stun do minion (initMinionModDB: PhysicalHeavyStunBuildup more 100, "
         "EnemyHeavyStunBuildup more 33 em Melee)",
         build("Ranger", 70, gems([("Wolf Pack", 15)])), ["Str"], ["HeavyStunBuildupAvg", "AverageDamage"])
    case("vida-como-es", "Fleshcrafting (nó 21164): Minions gain 15% of their maximum Life as Extra maximum Energy Shield "
         "(PercentStat: ceil(Life × 15%))",
         build("Witch", 70, gems([("Skeletal Warrior", 14)]), [SPIRIT, {"stat": "EnergyShield", "kind": "base", "value": 15, "source": "Custom",
               "target": "minion", "scale": {"percent_of": {"stats": ["Life"], "percent": 1.0}}}],
               ["+300 to Spirit", "Minions gain 15% of their maximum Life as Extra maximum Energy Shield"]),
         ["Str"], ["Life", "EnergyShield"])
    case("storm-mage-qualidade-es", "Skeletal Storm Mage 16 com 20% de qualidade: minion_maximum_life_%_to_gain_as_maximum_energy_shield "
         "(stat de qualidade, 1% por 1%): ceil(Life × 20%) de Energy Shield",
         build("Witch", 70, [{"gems": [{"name": "Skeletal Storm Mage", "level": 16, "quality": 20}]}]), ["Str"], ["Life", "EnergyShield"])
    case("swarm-ailments-no-alvo", "Azmerian Swarms 10 contra inimigo Chilled e Ignited: "
         "minion_damage_+%_final_per_different_elemental_ailment_on_target (um Damage more por ailment elemental no alvo, 2 valem)",
         build("Ranger", 70, gems([("Azmerian Swarms", 10)]), None, None, config={"conditionEnemyChilled": True, "conditionEnemyIgnited": True}),
         ["Str"], DAMAGE)
    case("swarm-sem-ailment", "Azmerian Swarms 10 sem ailment no alvo: nenhum dos cinco Damage more vale",
         build("Ranger", 70, gems([("Azmerian Swarms", 10)])), ["Str"], DAMAGE)

    case("idolos-do-dono", "Companions deal 10% increased damage per Idol in your Equipment (nó Idolatry; tag Multiplier IdolsInEquipment "
         "com actor = player): dois Idols (Hawk Idol, Rabbit Idol) no peito do dono, contados por calc-items como CalcSetup.lua",
         build("Ranger", 70, gems([("Wolf Pack", 15)]),
               [dict(minion_mod("Damage", "inc", 10, [{"flag": "SummonSkillType:CreatesCompanion"}]),
                     per={"stat": "Owner:Multiplier:IdolsInEquipment", "div": 1})],
               ["Companions deal 10% increased damage per Idol in your Equipment"],
               items=[{"slot": "Body Armour", "text": "Rarity: RARE\nGale Shell\nTrailblazer Armour\nItem Level: 80\nSockets: S S\n"
                       "Rune: Hawk Idol\nRune: Rabbit Idol\nImplicits: 2\n{enchant}{rune}10% increased Deflection Rating\n"
                       "{enchant}{rune}12% increased Rarity of Items found\n+75 to maximum Life\n"}]),
         ["Life"], DAMAGE)

    # A7. Quantidade por skill e total da matilha.
    # (nome, skill, nível da gem, classe, Life e TotalDPS por minion medidos no PoB 0.27.0 nesta build)
    for name, skill, level, cls, life, dps in (("cackling", "Cackling Companions", 9, "Ranger", 849, 8.505),
                                               ("raging-spirits", "Raging Spirits", 8, "Witch", 166, 14.88375),
                                               ("zombie", "Raise Zombie", 12, "Witch", None, None), ("unearth", "Unearth", 10, "Witch", None, None)):
        b = build(cls, 70, gems([(skill, level)]))
        if life is None:
            case("quantidade-" + name, f"{skill} {level}: quantidade = output.ActiveMinionLimit do PoB (CalcOffence.lua)", b, ["ActiveMinionLimit"], ["Life"])
            continue
        limit = {"cackling": 7, "raging-spirits": 10}[name]
        case("quantidade-" + name, f"{skill} {level}: quantidade = output.ActiveMinionLimit do PoB (CalcOffence.lua), conferida no campo do "
             f"jogador; Life e TotalDPS por minion conferidos no PoB. O PoB não tem total do bando: esperado PackCount = {limit} (o "
             f"ActiveMinionLimit do PoB), PackTotalLife = {limit} × {life} e PackTotalDPS = {limit} × {dps:g}",
             b, ["ActiveMinionLimit"], ["Life", "TotalDPS", "PackCount", "PackTotalLife", "PackTotalDPS"],
             {"minion.PackCount": limit, "minion.PackTotalLife": limit * life, "minion.PackTotalDPS": limit * dps})
    wolves = wolf_count(15)
    case("quantidade-wolf-pack", "Wolf Pack 15: o PoB 0.27.0 não lê skill_wolf_pack_size (mostra ActiveMinionLimit 0); esperado = valor do stat "
         f"da gem no nível 15 em gamedata/skills.json ({wolves:g}), texto do jogo 'Summons {{0}} Wolves' (Data/StatDescriptions). Life (1728) "
         f"e TotalDPS (24.28125) por lobo conferidos no PoB; PackTotalLife = {wolves:g} × 1728, PackTotalDPS = {wolves:g} × 24.28125",
         build("Ranger", 70, gems([("Wolf Pack", 15)])), ["ActiveMinionLimit"], ["Life", "TotalDPS", "PackCount", "PackTotalLife", "PackTotalDPS"],
         {"ActiveMinionLimit": wolves, "minion.PackCount": wolves, "minion.PackTotalLife": wolves * 1728, "minion.PackTotalDPS": wolves * 24.28125})
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    path = CALC / "oracle" / "cases" / "51-minion2-pob.json"
    out = cases()
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{path.name}: {len(out)} casos")


if __name__ == "__main__":
    main()
