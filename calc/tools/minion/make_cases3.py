"""Monta oracle/cases/52-minion3-pob.json: os casos da parte Minions 3, com o PoB 0.27.0 como gabarito.

Uso: python calc/tools/minion/make_cases3.py

Mesmo formato de make_cases2.py: build mínima, um assunto por caso; o lado do PoB recebe as mesmas linhas em
`config.customMods`, e a escolha de minion e de skill do minion vai em `build.minions` / `build.spectres`
(`tools/minion/pob_minion.py` as escreve no XML do PoB). Os casos saíram da varredura `tools/minion/sweep.py`
(o que diferia ou faltava antes desta parte).

`esperado` só entra em PackCombinedDPS, que o PoB não tem: é a quantidade (ActiveMinionLimit do PoB, conferido no
mesmo caso) × o CombinedDPS por minion (conferido no PoB no mesmo caso), com os dois números na nota.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from make_cases2 import SPIRIT, build, gems, minion_mod  # noqa: E402

CALC = Path(__file__).resolve().parents[2]
ZEALOT = "Metadata/Monsters/VaalMonsters/Zealots/VaalZealotSpearLightning"

DAMAGE = ["TotalDPS", "AverageDamage", "Speed", "CritChance", "HitChance"]
COMBINED = ["TotalDPS", "AverageDamage", "Speed", "Cooldown", "TotalDotDPS", "CombinedDPS", "CombinedAvg", "WithBleedDPS", "WithIgniteDPS",
            "WithPoisonDPS"]
# Defesas do minion que passaram a sair (módulos da parte Defesas rodando no minion, como `calcs.defence(env, env.minion)`).
EHP = ["Life", "LifeUnreserved", "TotalEHP", "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken",
       "ChaosMaximumHitTaken", "PhysicalTakenHit", "FireTakenHit", "ChaosTakenHit", "PhysicalDamageReduction", "EffectiveBlockChance",
       "StunThreshold", "StunAvoidChance", "StunDuration", "BlockDuration", "AilmentThreshold", "LifeRegenRecovery", "EnergyShieldRecharge",
       "MovementSpeedMod", "ActionSpeedMod"]


def cases() -> list[dict]:
    out = []

    def case(name: str, nota: str, b: dict, fields: list[str], minion_fields: list[str], esperado: dict | None = None) -> None:
        c = {"name": "minion3-" + name, "nota": nota, "build": b, "fields": fields, "minion_fields": minion_fields}
        if esperado:
            c["esperado"] = esperado
        out.append(c)

    def chosen(skill: int, minion: str | None = None) -> list[dict]:
        m = {"group": 1, "gem": 1, "skill": skill}
        if minion:
            m["minion"] = minion
        return [m]

    # 1. skillData.showAverage por skill (CalcOffence.lua: "if output.Cooldown and skillFlags.selfCast ... then
    #    skillData.showAverage = false"; `baseDPS = output[(skillData.showAverage and "AverageDamage") or "TotalDPS"]`).
    case("urso-slam-recarga", "Wild Protector 15, skill 2 do urso (CompanionBearSlam): ataque com "
         "base_skill_show_average_damage_instead_of_dps e recarga; no PoB a recarga desliga showAverage e CombinedDPS sai de TotalDPS + DoT",
         build("Witch", 80, gems([("Wild Protector", 15)]), [SPIRIT], ["+300 to Spirit"], minions=chosen(2)), ["Str"], COMBINED)
    case("urso-salto-sem-recarga", "Wild Protector 15, skill 3 do urso (CompanionBearLeapImpact): mesma marca, sem recarga; CombinedDPS do PoB "
         "= AverageDamage (dano por uso)",
         build("Witch", 80, gems([("Wild Protector", 15)]), [SPIRIT], ["+300 to Spirit"], minions=chosen(3)), ["Str"], [f for f in COMBINED if f != "Cooldown"])
    case("djinn-flame-slice", "Ruzhan, the Blazing Sword 15, skill 5 do djinn (FlameSliceFireDjinn): marca de dano por uso + recarga",
         build("Witch", 80, gems([("Ruzhan, the Blazing Sword", 15)]), [SPIRIT], ["+300 to Spirit"], minions=chosen(5, "FireDjinn")),
         ["Str"], COMBINED)

    # 2. Warcry de minion: WarcryCastTime de base 0,8 em todo ator (CalcSetup.lua, calcs.initModDB).
    case("brute-warcry", "Skeletal Brute 15, skill 3 (ShatteringRoarSkeletalBruteMinion): warcry do minion usa o WarcryCastTime de base "
         "(0,8 s, calcs.initModDB) do próprio minion",
         build("Witch", 80, gems([("Skeletal Brute", 15)]), [SPIRIT], ["+300 to Spirit"], minions=chosen(3, "RaisedSkeletonBrute")),
         ["Str"], ["Time", "WarcryCastTime", "Cooldown"])

    # 3. Recarga escrita no statSet (`baseMods = { skill("cooldown", 10.5) }`, Data/Skills/spectre.lua).
    case("espectro-recarga-no-statset", "Spectre gem 15 com Chaos Zealot (VaalZealotSpearLightning), skill 4 (GSVaalZealotLightningBlast): a "
         "recarga de 10,5 s vem de baseMods do statSet (skillData.cooldown) e limita o Speed (CalcOffence.lua, 'skill cooldown')",
         build("Witch", 80, gems([("Spectre: {0}", 15)]), [SPIRIT], ["+300 to Spirit"], spectres=[ZEALOT], minions=chosen(4, ZEALOT)),
         ["Str"], COMBINED + ["Time"])

    # 4. Contador do dono sem fonte: "per Idol in your Equipment" sem ídolo vale 0 (GetMultiplier do PoB), não é falta.
    case("idolos-zero", "Companions deal 10% increased damage per Idol in your Equipment (Idolatry) sem ídolo nenhum no dono: o contador "
         "Multiplier:IdolsInEquipment do dono vale 0 (soma dos Base no banco do dono) e a linha não muda o dano",
         build("Ranger", 70, gems([("Wolf Pack", 15)]),
               [dict(minion_mod("Damage", "inc", 10, [{"flag": "SummonSkillType:CreatesCompanion"}]),
                     per={"stat": "Owner:Multiplier:IdolsInEquipment", "div": 1})],
               ["Companions deal 10% increased damage per Idol in your Equipment"]),
         ["Str"], DAMAGE)

    # 5. Tempo de reviver, na saída do dono (CalcOffence.lua: "if skillModList:Flag(skillCfg, "RevivingMinion")").
    case("reviver-companion", "Wolf Pack 15 como skill principal: MinionRevivalSpeed = data.misc.CompanionRevivalTimeBase (15 s) / "
         "calcLib.mod(MinionRevivalSpeed), saída do jogador", build("Ranger", 70, gems([("Wolf Pack", 15)])), ["MinionRevivalSpeed"], ["Life"])
    case("reviver-companion-mais-rapido", "Wolf Pack 15 com Minions Revive 30% faster: 15 / 1,3",
         build("Ranger", 70, gems([("Wolf Pack", 15)]), [{"stat": "MinionRevivalSpeed", "kind": "inc", "value": 30, "source": "Custom"}],
               ["Minions Revive 30% faster"]),
         ["MinionRevivalSpeed"], ["Life"])
    case("reviver-minion", "Skeletal Warrior 14 com Minions Revive 25% faster: data.misc.MinionRevivalTimeBase (7,5 s) / 1,25",
         build("Witch", 70, gems([("Skeletal Warrior", 14)]), [SPIRIT, {"stat": "MinionRevivalSpeed", "kind": "inc", "value": 25, "source": "Custom"}],
               ["+300 to Spirit", "Minions Revive 25% faster"]),
         ["MinionRevivalSpeed"], ["Life"])

    # 6. "Companions gain your Strength" só vale em minion de skill Companion (CalcPerform.lua:
    #    `modDB:Flag(nil, "StrengthAddedToCompanions") and activeSkill.skillTypes[SkillType.Companion]`).
    gift = {"stat": "StrengthAddedToCompanions", "kind": "flag", "value": 1, "source": "Custom"}
    str_mod = {"stat": "Str", "kind": "base", "value": 100, "source": "Custom"}
    case("forca-do-dono-so-companion", "Companions gain your Strength com Skeletal Warrior 14 (não é Companion): a flag é lida e não aplica; "
         "Life do minion igual ao sem a linha",
         build("Witch", 70, gems([("Skeletal Warrior", 14)]), [SPIRIT, gift, str_mod], ["+300 to Spirit", "Companions gain your Strength", "+100 to Strength"]),
         ["Str"], ["Life"] + DAMAGE)
    case("forca-do-dono-companion", "Companions gain your Strength com Wolf Pack 15 (Companion) e +100 to Strength no dono: Str do dono entra no "
         "lobo (Life e dano por Str do minion)",
         build("Ranger", 70, gems([("Wolf Pack", 15)]), [gift, str_mod], ["Companions gain your Strength", "+100 to Strength"]),
         ["Str"], ["Life"] + DAMAGE)

    # 7. Defesas do minion (calcs.defence roda no minion: Modules/CalcPerform.lua, "calcs.defence(env, env.minion)").
    case("defesas-lobo", "Wolf Pack 15: EHP, golpe máximo, limiares e durações do lobo; StunDuration/BlockDuration com a base de minion "
         "(data.misc.MinionBaseStunDuration, CalcDefence.lua)", build("Ranger", 70, gems([("Wolf Pack", 15)])), ["Str"], EHP)
    case("defesas-warrior-com-mods", "Skeletal Warrior 14 com vida, resistência e redução física de minion: os campos de EHP seguem",
         build("Witch", 70, gems([("Skeletal Warrior", 14)]),
               [SPIRIT, minion_mod("Life", "inc", 40), minion_mod("ChaosResist", "base", 23), minion_mod("PhysicalDamageReduction", "base", 15)],
               ["+300 to Spirit", "Minions have 40% increased maximum Life", "Minions have +23% to Chaos Resistance",
                "Minions have 15% additional Physical Damage Reduction"]),
         ["Str"], EHP)
    case("defesas-storm-mage", "Skeletal Storm Mage 16 com 20% de qualidade (Energy Shield pelo Life): EHP com ES",
         build("Witch", 70, [{"gems": [{"name": "Skeletal Storm Mage", "level": 16, "quality": 20}]}]), ["Str"], EHP + ["EnergyShield"])
    case("defesas-espectro", "Spectre gem 15 com Chaos Zealot: defesas de espectro (resistências e evasão do monstro)",
         build("Witch", 80, gems([("Spectre: {0}", 15)]), [SPIRIT], ["+300 to Spirit"], spectres=[ZEALOT], minions=chosen(1, ZEALOT)),
         ["Str"], EHP + ["Evasion"])

    # 8. Supports da mesma família no grupo (CalcSetup.lua, addBestSupport): só um vale.
    case("mesma-familia-mastery", "Skeletal Arsonist 14 + Minion Mastery + Fire Mastery (as duas da gemFamily 'Mastery'): addBestSupport "
         "fica só com a última, e o nível da gem sobe 1, não 2 (Life do minion pelo nível)",
         build("Witch", 80, gems([("Skeletal Arsonist", 14), ("Minion Mastery", 1), ("Fire Mastery", 1)]), [SPIRIT], ["+300 to Spirit"]),
         ["Str"], ["Life", "Armour", "Evasion"] + DAMAGE)
    case("mesmo-support-duas-vezes", "Skeletal Arsonist 14 + Minion Mastery duas vezes: o mesmo efeito repetido conta uma vez só",
         build("Witch", 80, gems([("Skeletal Arsonist", 14), ("Minion Mastery", 1), ("Minion Mastery", 1)]), [SPIRIT], ["+300 to Spirit"]),
         ["Str"], ["Life", "Armour", "Evasion"] + DAMAGE)

    # 9. Condições "recently" do minion pela skill dele (CalcPerform.lua, doActorAttribsConditions no minion) e
    #    Unholy Might no minion (doActorMisc: 30% do dano como Chaos extra).
    case("bateu-recentemente", "Minions deal 30% increased Damage if you've Hit Recently (Emboldening Lead) com Skeletal Warrior 14: a "
         "condição HitRecently é ligada no minion pela skill dele, que bate (modo de combate, padrão do PoB)",
         build("Witch", 70, gems([("Skeletal Warrior", 14)]), [SPIRIT, minion_mod("Damage", "inc", 30, [{"flag": "HitRecently"}])],
               ["+300 to Spirit", "Minions deal 30% increased Damage if you've Hit Recently"]),
         ["Str"], DAMAGE)
    case("unholy-might", "Minions have Unholy Might (Vis Mortis) com Skeletal Warrior 14: DamageGainAsChaos 30 no minion",
         build("Witch", 70, gems([("Skeletal Warrior", 14)]), [SPIRIT, minion_mod("Condition:UnholyMight", "flag", 1)],
               ["+300 to Spirit", "Minions have Unholy Might"]),
         ["Str"], DAMAGE + ["ChaosStoredCombinedAvg", "PhysicalStoredCombinedAvg", "CombinedDPS"])

    # 10. DPS do bando com DoT: PackCombinedDPS = quantidade × CombinedDPS por minion.
    #    Raging Spirits 8 (Witch 70): ActiveMinionLimit 10 e CombinedDPS por espírito conferidos no PoB neste mesmo caso.
    case("bando-combined", "Raging Spirits 8: o PoB não tem total do bando; esperado PackCombinedDPS = ActiveMinionLimit do PoB (10) × "
         "CombinedDPS por espírito do PoB (14.88375)",
         build("Witch", 70, gems([("Raging Spirits", 8)])), ["ActiveMinionLimit"], ["CombinedDPS", "PackCount", "PackCombinedDPS"],
         {"minion.PackCount": 10, "minion.PackCombinedDPS": 10 * 14.88375})

    # 11. O que o dono dá aos aliados pela árvore e por nó ungido no amuleto (2026-12-24). Só o nó, sem caminho: o
    #     laboratório o mantém ligado porque a build é montada pela lista de nós.
    amulet = "Rarity: RARE\nHorror Medallion\nStellar Amulet\nItem Level: 80\nImplicits: 2\n{enchant}Allocates %s\n+6 to all Attributes\n+40 to maximum Life\n"
    warrior = gems([("Skeletal Warrior", 14)])
    for key, node, what in (("aliados", "Warlord Leader", "nó 14761, 'Allies in your Presence deal 40% increased Damage' (ExtraAura onlyAllies), no Skeletal Warrior 14"),
                            ("gigante", "Gigantic Following", "nó 46365, 'Your Minions are Gigantic' (20% more Life e Damage, doActorMisc), no Skeletal Warrior 14"),):
        case("ungido-" + key, f"Amuleto com 'Allocates {node}': {what}. O nó do amuleto vale como alocado (CalcSetup.lua, 'Add granted passives')",
             build("Witch", 70, warrior, [SPIRIT], ["+300 to Spirit"], items=[{"slot": "Amulet", "text": amulet % node}]),
             ["Life", "Str"], ["Life"] + DAMAGE)
    case("ungido-companion", "Amuleto com 'Allocates Unspoken Bond' (nó 33585: Companions have +30% to Chaos e a all Elemental Resistances) no Wolf Pack 15",
         build("Ranger", 70, gems([("Wolf Pack", 15)]), items=[{"slot": "Amulet", "text": amulet % "Unspoken Bond"}]),
         ["Life"], ["Life", "FireResist", "ColdResist", "ChaosResist"])
    case("ungido-jogador", "Amuleto com 'Allocates Beef' (nó 25482, +25 to Strength): o nó ungido vale para o jogador",
         build("Witch", 70, [], items=[{"slot": "Amulet", "text": amulet % "Beef"}]), ["Str", "Life"], [])
    case("ungido-ja-alocado", "O mesmo amuleto com o nó 25482 já alocado na árvore: conta uma vez só",
         build("Witch", 70, [], passives=[25482], items=[{"slot": "Amulet", "text": amulet % "Beef"}]), ["Str", "Life"], [])
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    path = CALC / "oracle" / "cases" / "52-minion3-pob.json"
    out = cases()
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"{path.name}: {len(out)} casos")


if __name__ == "__main__":
    main()
