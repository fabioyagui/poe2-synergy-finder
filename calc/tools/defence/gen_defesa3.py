"""Gera os casos `oracle/cases/22-defesa3-*.json` (parte Defesa 3: frascos, recoup, ailments no próprio ator).

Cada caso é montado no PoB do Finder (o mesmo caminho do `oracle/parity.py`). Dos campos candidatos ficam só os que
o PoB devolve como número. Dois tipos de campo não estão na saída principal do PoB e vão em `esperado`, com a fonte na
`nota`:
  - `Flask<N>:<campo>`: o PoB só mostra no tooltip do frasco ("Effective flask stats", Classes/ItemsTab.lua); o valor
    é o do texto do tooltip (inteiros truncados por `%d`, durações com 2 casas), lido por `flask_probe`;
  - `FlaskEffect`, `FlaskChargeGen`, `LifeFlaskChargeGen`, `ManaFlaskChargeGen`, `UtilityFlaskChargeGen`: o PoB só
    escreve na saída da aba Calcs (CalcPerform.lua, dentro de `if breakdown`).

Uso (na raiz do Finder ou de qualquer pasta): python calc/tools/defence/gen_defesa3.py
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
FINDER = CALC.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(CALC / "oracle"))
import flask_probe  # noqa: E402
import parity  # noqa: E402

LIFE_FLASK = {"slot": "Flask 1", "text": "Rarity: Normal\nUltimate Life Flask\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 80\n"}
MANA_FLASK = {"slot": "Flask 2", "text": "Rarity: Normal\nUltimate Mana Flask\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 80\n"}
ARMOUR = {"slot": "Body Armour", "text": "Rarity: Normal\nVaal Cuirass\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 80\n"}

DMG = ["Physical", "Lightning", "Cold", "Fire", "Chaos"]
RES = ["Life", "Mana", "EnergyShield"]
AIL = ["Bleed", "Poison", "Ignite", "Chill", "Freeze", "Shock"]

CALCS_ONLY = ["FlaskEffect", "FlaskChargeGen", "LifeFlaskChargeGen", "ManaFlaskChargeGen", "UtilityFlaskChargeGen"]
FLASK_OUT = ["LifeFlaskRecovery", "LifeFlask1MaxCharges", "LifeFlask2MaxCharges", "ManaFlask1MaxCharges", "ManaFlask2MaxCharges"]
RECOVERY = ["Life", "Mana", "EnergyShield", "LifeRecovery", "ManaRecovery", "EnergyShieldRecovery", "WardRecovery",
            "LifeRegenRecovery", "ManaRegenRecovery", "EnergyShieldRegenRecovery", "WardRegenRecovery",
            "LifeRecoveryRateMod", "ManaRecoveryRateMod", "EnergyShieldRecoveryRateMod"]
GUARD = ["sharedGuardAbsorbRate", "sharedGuardAbsorb", "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "TotalEHP"]
RECOUP = (["anyRecoup"] + [f"{r}Recoup" for r in RES] + [f"{d}{r}Recoup" for d in DMG for r in RES]
          + [f"PhysicalDamageMitigated{r}PseudoRecoup" for r in RES] + [f"PhysicalDamageMitigated{r}PseudoRecoupDuration" for r in RES]
          + [f"{d}RecoupableDamageTaken" for d in DMG] + [f"Total{r}RecoupRecovery" for r in RES] + [f"Total{r}PseudoRecoup" for r in RES]
          + [f"{r}RecoupRecoveryMax" for r in RES] + [f"{r}RecoupRecoveryAvg" for r in RES]
          + ["LifeLossLostOverTime", "LifeBelowHalfLossLostOverTime", "LifeLossLostMax", "LifeLossLostAvg",
             "netLifeRecoupAndLossLostOverTimeMax", "netLifeRecoupAndLossLostOverTimeAvg", "TotalEHP", "EHPSurvivalTime",
             "Life", "Mana", "EnergyShield", "Armour"])
SELF = (["DebuffExpirationRate", "DebuffExpirationModifier", "SelfBlindDuration"] + [f"Self{a}Duration" for a in AIL]
        + [f"Self{a}Effect" for a in AIL])


def m(stat, kind, value):
    return {"stat": stat, "kind": kind, "value": value, "source": "Custom"}


def f(stat):
    return m(stat, "flag", 1)


# (linha do jogo para o PoB, modificadores equivalentes para o motor)
L = {
    "life_rec": ("20% increased Life Recovery from Flasks", [m("FlaskLifeRecovery", "inc", 20)]),
    "life_rate": ("40% increased Flask Life Recovery rate", [m("FlaskLifeRecoveryRate", "inc", 40)]),
    "mana_rec": ("30% increased Mana Recovery from Flasks", [m("FlaskManaRecovery", "inc", 30)]),
    "mana_rate": ("25% increased Flask Mana Recovery rate", [m("FlaskManaRecoveryRate", "inc", 25)]),
    "both_rec": ("20% increased Life and Mana Recovery from Flasks", [m("FlaskLifeRecovery", "inc", 20), m("FlaskManaRecovery", "inc", 20)]),
    "duration": ("10% increased Flask Effect Duration", [m("FlaskDuration", "inc", 10)]),
    "life_gen": ("Life Flasks gain 0.25 charges per Second", [m("LifeFlaskChargesGenerated", "base", 0.25)]),
    "mana_gen": ("Mana Flasks gain 0.17 charges per Second", [m("ManaFlaskChargesGenerated", "base", 0.17)]),
    "all_gen": ("Flasks gain 0.5 charges per Second", [m("FlaskChargesGenerated", "base", 0.5)]),
    "gained": ("10% increased Flask Charges gained", [m("FlaskChargesGained", "inc", 10)]),
    "life_gained": ("20% increased Life Flask Charges gained", [m("LifeFlaskChargesGained", "inc", 20)]),
    "mana_gained": ("25% increased Mana Flask Charges gained", [m("ManaFlaskChargesGained", "inc", 25)]),
    "used": ("15% reduced Flask Charges used", [m("FlaskChargesUsed", "inc", -15)]),
    "effect": ("Flasks applied to you have 25% increased Effect", [m("FlaskEffect", "inc", 25)]),
    "instant": ("Life Recovery from Flasks is instant", [m("LifeFlaskInstantRecovery", "base", 100)]),
    "life_kept": ("Life Flask Effects are not removed when Unreserved Life is filled", [f("LifeFlaskEffectNotRemoved")]),
    "mana_kept": ("Effect is not removed when Unreserved Mana is filled", [f("ManaFlaskEffectNotRemoved")]),
    "life_to_es": ("Life Recovery from Flasks also applies to Energy Shield", [f("LifeFlaskAppliesToEnergyShield")]),
    "life_es_instead": ("Life Recovery from Flasks applies to Energy Shield instead", [f("LifeFlaskAppliesToEnergyShield"), f("LifeFlaskDoesNotApply")]),
    "life_to_ward": ("50% Life Recovery from Flasks also applies to Runic Ward", [m("LifeFlaskRecoveryAppliesToWard", "base", 50)]),
    "mana_to_life": ("Non-instant Mana Recovery from Flasks is also Recovered as Life", [f("ManaFlaskAppliesToLife")]),
    "life_guard": ("Life Flasks applied to you grant Guard for 4 seconds equal to 8% of the Life Recovery they apply", [m("GuardFromLifeFlaskRecovery", "base", 8)]),
    "mana_guard": ("Using a Mana Flask grants Guard equal to 100% of Flask's Recovery Amount for 4 seconds", [m("GuardFromManaFlaskRecovery", "base", 100)]),
    "life_rate_all": ("15% increased Life Recovery rate", [m("LifeRecoveryRate", "inc", 15)]),
    "es": ("+200 to maximum Energy Shield", [m("EnergyShield", "base", 200)]),
    # recoup
    "recoup_life": ("10% of Damage taken Recouped as Life", [m("LifeRecoup", "base", 10)]),
    "recoup_mana": ("12% of Damage taken Recouped as Mana", [m("ManaRecoup", "base", 12)]),
    "recoup_es": ("8% of Damage taken Recouped as Energy Shield", [m("EnergyShieldRecoup", "base", 8)]),
    "recoup_fire": ("15% of Fire Damage taken Recouped as Life", [m("FireLifeRecoup", "base", 15)]),
    "recoup_phys": ("20% of Physical Damage taken Recouped as Life", [m("PhysicalLifeRecoup", "base", 20)]),
    "recoup_4s": ("Recoup Effects instead occur over 4 seconds", [f("4SecondRecoup")]),
    "recoup_life_4s": ("Life Recoup Effects instead occur over 4 seconds", [f("4SecondLifeRecoup")]),
    "sacrosanctum": ("Damage taken Recouped as Life is also Recouped as Energy Shield", [f("AddLifeRecoupToEnergyShieldRecoup")]),
    "pseudo_life": ("3% of Physical Damage prevented from Hits in the past 10 seconds is regenerated as Life per second",
                    [m("PhysicalDamageMitigatedLifePseudoRecoup", "base", 30), m("PhysicalDamageMitigatedLifePseudoRecoupDuration", "base", 10)]),
    "pseudo_es": ("2% of Physical Damage prevented from Hits Recently is Regenerated as Energy Shield per second",
                  [m("PhysicalDamageMitigatedEnergyShieldPseudoRecoup", "base", 8)]),
    "petrified": ("When taking damage from hits, 30% of life loss is prevented, then 50% of life loss prevented this way is lost over 4 seconds",
                  [m("LifeLossPrevented", "base", 30), m("LifeLossLost", "base", 50)]),
    "life_regen_inc": ("30% increased Life Regeneration rate", [m("LifeRegen", "inc", 30)]),
    # ailments no próprio ator
    "expire": ("Debuffs on you expire 20% faster", [m("SelfDebuffExpirationRate", "base", 20)]),
    "ignite_dur": ("25% reduced Ignite Duration on you", [m("SelfIgniteDuration", "inc", -25)]),
    "shock_dur": ("30% reduced Shock duration on you", [m("SelfShockDuration", "inc", -30)]),
    "chill_dur": ("15% increased Chill Duration on you", [m("SelfChillDuration", "inc", 15)]),
    "freeze_dur": ("40% reduced Freeze Duration on you", [m("SelfFreezeDuration", "inc", -40)]),
    "bleed_dur": ("35% reduced Bleeding Duration on you", [m("SelfBleedDuration", "inc", -35)]),
    "poison_dur": ("20% reduced Poison Duration on you", [m("SelfPoisonDuration", "inc", -20)]),
    "ailment_dur": ("10% reduced duration of Ailments on you", [m("SelfAilmentDuration", "inc", -10)]),
    "ignite_all": ("Modifiers to Ignite Duration on you apply to all Elemental Ailments", [f("IgniteDurationAppliesToElementalAilments")]),
    "chill_eff": ("20% reduced Effect of Chill on you", [m("SelfChillEffect", "inc", -20)]),
    "shock_eff": ("30% reduced Effect of Shock on you", [m("SelfShockEffect", "inc", -30)]),
    "ignite_eff": ("25% reduced Magnitude of Ignite on you", [m("SelfIgniteEffect", "inc", -25)]),
    "bleed_eff": ("15% reduced Magnitude of Bleeding on you", [m("SelfBleedEffect", "inc", -15)]),
}

FLASKS = [LIFE_FLASK, MANA_FLASK]
TOOLTIP = "campos Flask<N>:* = texto do tooltip do frasco no PoB (ItemsTab.lua, inteiros truncados); FlaskEffect e *ChargeGen = saída da aba Calcs"


def case(file, name, what, lines, fields, cls="Warrior", level=60, items=(), config=None, flasks=False, tol=None):
    return {"file": file, "name": f"defesa3-{name}", "what": what, "lines": lines, "fields": fields, "class": cls, "level": level,
            "items": list(items), "config": config or {}, "flasks": flasks, "tol": tol}


F, R, S = "22-defesa3-frascos.json", "22-defesa3-recoup.json", "22-defesa3-ailments.json"
FL = FLASK_OUT + CALCS_ONLY
CASES = [
    case(F, "frasco-sem-mods", "frascos brancos de Life e Mana, desligados: só os contadores de cargas e a recuperação do frasco de Life",
         [], FL + RECOVERY, items=FLASKS, flasks=True),
    case(F, "frasco-vida-recuperacao", "frasco de Life desligado: recuperação por uso, taxa, duração e cargas (tooltip)",
         ["life_rec", "life_rate", "duration", "life_gen", "gained", "used"], FL + RECOVERY, items=FLASKS, flasks=True),
    case(F, "frasco-mana-recuperacao", "frasco de Mana desligado: recuperação por uso, taxa, duração e cargas (tooltip); a recuperação de Mana também como Life",
         ["mana_rec", "mana_rate", "duration", "mana_gen", "mana_gained", "all_gen", "mana_to_life", "life_rate_all"], FL + RECOVERY, items=FLASKS, flasks=True, cls="Sorceress"),
    case(F, "frasco-vida-instantaneo", "Life Recovery from Flasks is instant: tudo no instante, sem parte gradual",
         ["instant", "life_rec", "life_gained", "life_gen"], FL + RECOVERY, items=FLASKS, flasks=True),
    case(F, "frasco-efeito", "Flask Effect global: entra na recuperação por uso e no modificador de efeito do tooltip",
         ["effect", "both_rec"], FL + RECOVERY, items=FLASKS, flasks=True),
    case(F, "frasco-vida-ligado-sem-efeito-mantido", "frasco de Life ligado sem 'not removed': o PoB não dá recuperação por segundo (calcFlaskRecovery)",
         ["life_rec"], FL + RECOVERY, items=FLASKS, flasks=True, config={"activeFlask1": True}),
    case(F, "frasco-vida-ligado-efeito-mantido", "frasco de Life ligado com 'not removed': LifeRecovery por segundo e uptime",
         ["life_kept", "life_rec", "all_gen"], FL + RECOVERY, items=FLASKS, flasks=True, config={"activeFlask1": True}),
    case(F, "frasco-vida-ligado-taxa-e-duracao", "frasco de Life ligado com 'not removed', taxa de recuperação e duração do frasco",
         ["life_kept", "life_rate", "duration", "life_gen", "life_rate_all"], FL + RECOVERY, items=FLASKS, flasks=True, config={"activeFlask1": True}),
    case(F, "frasco-vida-ligado-com-efeito", "frasco de Life ligado, 'not removed' e Flask Effect: a recuperação por segundo é escalada (ScaleAddMod)",
         ["life_kept", "effect", "life_rec"], FL + RECOVERY, items=FLASKS, flasks=True, config={"activeFlask1": True}),
    case(F, "frasco-vida-ligado-es-e-ward", "frasco de Life ligado: recuperação também em Energy Shield e 50% em Runic Ward",
         ["life_kept", "life_to_es", "life_to_ward", "es", "life_rec"], FL + RECOVERY, items=FLASKS, flasks=True, config={"activeFlask1": True}),
    case(F, "frasco-vida-ligado-es-no-lugar", "Life Recovery from Flasks applies to Energy Shield instead",
         ["life_kept", "life_es_instead", "es"], FL + RECOVERY, items=FLASKS, flasks=True, config={"activeFlask1": True}),
    case(F, "frasco-mana-ligado-efeito-mantido", "frasco de Mana ligado com 'not removed': ManaRecovery por segundo, também como Life",
         ["mana_kept", "mana_rec", "mana_to_life", "all_gen"], FL + RECOVERY, items=FLASKS, flasks=True, config={"activeFlask2": True}, cls="Sorceress"),
    case(F, "frasco-dois-ligados", "os dois frascos ligados com 'not removed'",
         ["life_kept", "mana_kept", "both_rec", "duration"], FL + RECOVERY, items=FLASKS, flasks=True, config={"activeFlask1": True, "activeFlask2": True}),
    case(F, "frasco-vida-guard", "Guard do frasco de Life (addFlaskGuard): 8% da recuperação vira Guard no EHP",
         ["life_guard", "life_rec", "duration"], FL + RECOVERY + GUARD, items=FLASKS, flasks=True, config={"activeFlask1": True}),
    case(F, "frasco-mana-guard", "Guard do frasco de Mana (addFlaskGuard): 100% da recuperação vira Guard no EHP",
         ["mana_guard", "mana_rec"], FL + RECOVERY + GUARD, items=FLASKS, flasks=True, config={"activeFlask2": True}),
    case(F, "frasco-guard-desligado", "Guard de frasco com o frasco desligado: nada",
         ["life_guard", "mana_guard"], FL + RECOVERY + GUARD, items=FLASKS, flasks=True),
    case(F, "frasco-magico-mods-locais", "frasco mágico com mods locais (quantidade, cargas por uso, cargas por segundo)",
         ["life_rec", "life_gen"], FL + RECOVERY, flasks=True,
         items=[{"slot": "Flask 1", "text": "Rarity: Magic\nSeething Ultimate Life Flask of the Doctor\n--------\nQuality: +20% (augmented)\n--------\nItem Level: 80\n--------\n60% increased Amount Recovered\n25% reduced Charges per use\n"}, MANA_FLASK]),
    case(R, "recoup-tres-recursos", "recoup de Life, Mana e Energy Shield e o que o EHP recupera (8 s)",
         ["recoup_life", "recoup_mana", "recoup_es", "es"], RECOUP),
    case(R, "recoup-por-tipo", "recoup por tipo de dano (Fire, Physical) somado ao genérico",
         ["recoup_life", "recoup_fire", "recoup_phys", "life_rate_all"], RECOUP, items=[ARMOUR]),
    case(R, "recoup-4-segundos", "Recoup Effects instead occur over 4 seconds",
         ["recoup_life", "recoup_mana", "recoup_4s"], RECOUP),
    case(R, "recoup-life-4-segundos", "Life Recoup Effects instead occur over 4 seconds (só Life)",
         ["recoup_life", "recoup_mana", "recoup_life_4s"], RECOUP),
    case(R, "recoup-sacrosanctum", "Damage taken Recouped as Life is also Recouped as Energy Shield (ReplaceMod em EnergyShieldRecoup)",
         ["recoup_life", "recoup_fire", "recoup_es", "sacrosanctum", "es"], RECOUP),
    case(R, "recoup-pseudo-vida", "dano físico prevenido regenerado como Life (pseudo recoup, 10 s), com armadura",
         ["pseudo_life", "life_regen_inc"], RECOUP, items=[ARMOUR]),
    case(R, "recoup-pseudo-es", "dano físico prevenido regenerado como Energy Shield (pseudo recoup, 4 s), com armadura",
         ["pseudo_es", "es", "recoup_life"], RECOUP, items=[ARMOUR]),
    case(R, "recoup-perda-de-vida-adiada", "30% da perda de Life prevenida e 50% dela perdida em 4 s (LifeLossLost*)",
         ["petrified"], RECOUP),
    case(R, "recoup-com-perda-de-vida-adiada", "recoup de Life junto da perda de Life adiada: recuperação líquida",
         ["petrified", "recoup_life", "recoup_phys"], RECOUP, items=[ARMOUR]),
    case(S, "ailments-em-si-padrao", "sem modificadores: durações e efeitos de ailment no próprio ator",
         [], SELF),
    case(S, "ailments-em-si-duracao", "duração de cada ailment no próprio ator e de todos os ailments",
         ["ignite_dur", "shock_dur", "chill_dur", "freeze_dur", "bleed_dur", "poison_dur", "ailment_dur"], SELF, cls="Monk", level=70),
    case(S, "ailments-em-si-debuffs-expiram", "Debuffs on you expire faster junto das durações",
         ["expire", "ignite_dur", "poison_dur"], SELF, cls="Ranger", level=45),
    case(S, "ailments-em-si-ignite-para-todos", "Modifiers to Ignite Duration on you apply to all Elemental Ailments",
         ["ignite_all", "ignite_dur", "shock_dur", "ailment_dur"], SELF, cls="Sorceress", level=80),
    case(S, "ailments-em-si-efeito", "efeito de Chill, Shock, Ignite e Bleeding no próprio ator",
         ["chill_eff", "shock_eff", "ignite_eff", "bleed_eff", "expire"], SELF, cls="Witch", level=55),
]


def main() -> None:
    os.chdir(FINDER)
    sys.path.insert(0, str(FINDER))
    from src.lab import Lab
    files: dict[str, list] = {}
    with Lab() as lab, tempfile.TemporaryDirectory(prefix="defesa3-") as tmp:
        for c in CASES:
            lines = [L[k][0] for k in c["lines"]]
            mods = [mod for k in c["lines"] for mod in L[k][1]]
            build = {"class": c["class"], "level": c["level"]}
            if c["items"]:
                build["items"] = c["items"]
            if mods:
                build["mods"] = mods
            config = dict(c["config"])
            if lines:
                config["customMods"] = "\n".join(lines)
            if config:
                build["config"] = config
            candidates = list(dict.fromkeys(c["fields"]))
            got = parity.measure_pob(lab, {"name": c["name"], "build": build, "fields": candidates})["fields"]
            number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
            fields = [k for k in candidates if number(got.get(k))]
            esperado, truncados = {}, []
            if c["flasks"]:
                xml = Path(tmp) / (c["name"] + ".xml")
                xml.write_text(lab.export_xml(), encoding="utf-8")
                probe = flask_probe.ask(xml, CALCS_ONLY)
                for k in CALCS_ONLY:
                    if k not in fields and number(probe["calcs"].get(k)):
                        esperado[k] = probe["calcs"][k]
                for slot, flask in probe["flasks"].items():
                    if flask.get("error"):
                        raise SystemExit(f"{c['name']}: tooltip do {slot} falhou: {flask['error']}")
                    esperado.update(flask_probe.tooltip_fields(flask["lines"], slot.replace(" ", "")))
                # O tooltip trunca (`%d`, `%.2f`). Cada campo do tooltip é conferido aqui contra o motor por truncamento;
                # o que não cabe na tolerância do `parity.py` por causa do truncamento fica fora do caso e vai na nota.
                motor = parity.run_engine([{"build": build}])[0]["output"]
                for k in [k for k in esperado if ":" in k]:
                    want, have = esperado[k], motor.get(k)
                    if have is None:
                        continue      # o `parity.py` acusa a falta
                    if abs(have - want) <= max(0.06, 0.005 * abs(want)):
                        continue
                    places = 2 if k.endswith("Duration") or k.endswith("ChargesGenerated") else 0
                    shown = float(("%." + str(places) + "f") % have) if places else float(int(have))
                    if shown == want:
                        truncados.append(f"{k} {want:g} (motor {have:.4g})")
                        del esperado[k]
                fields += [k for k in esperado if k not in fields]
            nota = c["what"] + ("; customMods: " + " | ".join(lines) if lines else "; sem customMods")
            if esperado:
                nota += "; " + TOOLTIP
            if truncados:
                nota += "; fora do caso por truncamento do tooltip, conferidos no gerador: " + ", ".join(truncados)
            out = {"name": c["name"], "nota": nota, "build": build, "fields": fields}
            if esperado:
                out["esperado"] = esperado
            if c["tol"]:
                out["tol"] = c["tol"]
            files.setdefault(c["file"], []).append(out)
            print(f"{c['name']}: {len(fields)} campos ({len(esperado)} de tooltip/Calcs)")
    for name, cases in files.items():
        (CALC / "oracle" / "cases" / name).write_text(json.dumps(cases, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print("gravado", name, len(cases))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
