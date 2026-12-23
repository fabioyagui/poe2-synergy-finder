"""Gera oracle/cases/33-itens4-*.json (parte Itens 4): qualidade de item colado (`ItemClass:NormaliseQuality`) e
linhas com faixa `{range:x}(a-b)` (`itemLib.applyRange`), catalisador, `{corruptedRange:}`, "modifier magnitudes" e
linha de valor zero. O gabarito vem do PoB pelo `oracle/parity.py`, que põe cada item na build com `add_item_text`
(a mesma via de colar um item). Uso: python calc/tools/items/make_cases4.py
"""
from __future__ import annotations

import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
sys.path.insert(0, str(HERE))
from make_cases2 import DEF, HIT, UID, build, item  # noqa: E402

DEF4 = DEF + ["LifeRegenRecovery", "StunThreshold"]
FLASK = ["LifeFlaskRecovery", "LifeFlask1MaxCharges", "Life", "Mana"]
BONE = [[("Boneshatter", 8, 0)]]


def case(name: str, nota: str, b: dict, fields: list[str]) -> dict:
    return {"name": f"itens4-{name}", "nota": nota, "build": b, "fields": fields}


def pob(rarity: str, name: str | None, base: str, *lines: str, head: tuple[str, ...] = (), quality: int | None = 20, implicits: int = 0) -> str:
    """Texto no formato que o PoB grava dentro de `<Item>` (marcas `{tags:}`, `{range:}` na frente da linha)."""
    out = [f"Rarity: {rarity.upper()}"]
    if name:
        out.append(name)
    out.append(base)
    out += list(head)
    out.append("Item Level: 80")
    if quality is not None:
        out.append(f"Quality: {quality}")
    out.append(f"Implicits: {implicits}")
    out += list(lines)
    return "\n".join(out) + "\n"


def quality() -> list[dict]:
    q = "ItemClass:NormaliseQuality (Classes/Item.lua), item colado na build: "
    warrior = lambda items, gems=None: build("Warrior", 30, items, gems, enemy=bool(gems))  # noqa: E731
    return [
        case("qualidade-arma-sem-linha", q + "arma branca sem a linha `Quality:` fica com 20% (dano físico da base x 1,2)",
             warrior([("Weapon 1", item("Normal", "Wooden Club"))], BONE), HIT),
        case("qualidade-arma-q20", q + "a mesma arma com `Quality: 20` (controle: mesmo resultado)",
             warrior([("Weapon 1", item("Normal", "Wooden Club", quality=20))], BONE), HIT),
        case("qualidade-arma-q8", q + "arma com 8% no texto e sem `Unique ID:` sobe para 20%",
             warrior([("Weapon 1", item("Normal", "Felled Greatclub", quality=8))], BONE), HIT),
        case("qualidade-arma-rara-sem-linha", q + "arma rara com dano local e sem a linha `Quality:`: 20% sobre a base com os mods locais",
             warrior([("Weapon 1", item("Rare", "Felled Greatclub", "Adds 10 to 20 Physical Damage", "50% increased Physical Damage",
                                        "Adds 5 to 9 Fire Damage", name="Teste Qualidade"))], BONE), HIT),
        case("qualidade-peito-sem-linha", q + "armadura sem a linha `Quality:` fica com 20%",
             build("Warrior", 60, [("Body Armour", item("Normal", "Colosseum Plate"))]), DEF),
        case("qualidade-peito-q12", q + "armadura com 12% no texto sobe para 20%",
             build("Warrior", 60, [("Body Armour", item("Normal", "Colosseum Plate", quality=12))]), DEF),
        case("qualidade-conjunto-sem-linha", q + "elmo, peito, luvas, botas e escudo brancos sem a linha `Quality:`, arma com 20",
             build("Warrior", 60, [("Weapon 1", item("Normal", "Wooden Club", quality=20)), ("Weapon 2", item("Normal", "Stone Tower Shield")),
                                   ("Body Armour", item("Normal", "Colosseum Plate")), ("Gloves", item("Normal", "Vaal Gloves")),
                                   ("Boots", item("Normal", "Sandsworn Sandals")), ("Helmet", item("Normal", "Fierce Greathelm"))]), DEF),
        case("qualidade-peito-raro-sem-linha", q + "armadura rara com '% increased Armour' e sem a linha `Quality:`",
             build("Warrior", 60, [("Body Armour", item("Rare", "Colosseum Plate", "80% increased Armour", "+60 to Armour", "+40 to maximum Life",
                                                        name="Teste Qualidade"))]), DEF),
        case("qualidade-frasco-sem-linha", q + "frasco de Life sem a linha `Quality:` fica com 20% (recuperação da base x 1,2)",
             build("Warrior", 60, [("Flask 1", item("Normal", "Ultimate Life Flask"))]), FLASK),
        case("qualidade-frasco-q20", q + "o mesmo frasco com `Quality: 20` (controle)",
             build("Warrior", 60, [("Flask 1", item("Normal", "Ultimate Life Flask", quality=20))]), FLASK),
        case("qualidade-frasco-q5", q + "frasco com 5% no texto sobe para 20%",
             build("Warrior", 60, [("Flask 1", item("Normal", "Ultimate Life Flask", quality=5))]), FLASK),
        case("qualidade-frasco-sem-linha-unique-id", q + "frasco sem a linha `Quality:` e com `Unique ID:` (importado do jogo) fica com 0",
             build("Warrior", 60, [("Flask 1", item("Normal", "Ultimate Life Flask", extra=(UID,)))]), FLASK),
        case("qualidade-frasco-q5-unique-id", q + "frasco com 5% e `Unique ID:` fica com 5%",
             build("Warrior", 60, [("Flask 1", item("Normal", "Ultimate Life Flask", quality=5, extra=(UID,)))]), FLASK),
        case("qualidade-frasco-magico-sem-linha", q + "frasco mágico com 'increased Amount Recovered' e sem a linha `Quality:`",
             build("Warrior", 60, [("Flask 1", item("Magic", "Ultimate Life Flask", "48% increased Amount Recovered", name="Teste Ultimate Life Flask"))]), FLASK),
    ]


RES = "{tags:elemental_resistance,lightning_resistance,elemental,lightning,resistance}"
FIRE = "{tags:elemental_resistance,fire_resistance,elemental,fire,resistance}"
LIFE = "{tags:resource,life}"


def knight_items() -> dict[int, str]:
    root = ET.parse(CALC / "oracle" / "builds" / "reais" / "knight-cetro-l85.xml").getroot()
    return {int(i.get("id")): (i.text or "").strip() + "\n" for i in root.find("Items").findall("Item")}


def ranges() -> list[dict]:
    r = "itemLib.applyRange (Modules/ItemTools.lua): "
    k = knight_items()
    real = "item do personagem real de oracle/builds/reais/knight-cetro-l85.xml (importado da API da GGG pelo PoB), como está no XML: "
    out = [
        case("faixa-luvas-reais", real + "luvas raras com 4 linhas `{range:}` (Armour, Attack Speed, Lightning Resistance, leech com decimais) e runa",
             build("Warrior", 85, [("Gloves", k[1])]), DEF4),
        case("faixa-escudo-unique-real", real + "Aegis Aurora, `(200-300)% increased Armour and Energy Shield` a 0,22 e `+(15-25)%` de resistências a 0,2",
             build("Warrior", 85, [("Weapon 2", k[2])]), DEF4),
        case("faixa-anel-catalisador-real", real + "anel com `Catalyst: Xoph's` e `CatalystQuality: 10` (as linhas com a tag fire sobem 10%, arredondadas para baixo)",
             build("Warrior", 85, [("Ring 1", k[5])]), DEF4),
        case("faixa-cinto-real", real + "cinto com Life a 0,105263, Strength, Cold Resistance e Stun Threshold a 0,021739",
             build("Warrior", 85, [("Belt", k[11])]), DEF4 + ["CharmLimit"]),
        case("faixa-anel-regen-real", real + "anel com `(9.1-13) Life Regeneration per second` a 0,487179 (uma casa decimal) e Life a 0,052632",
             build("Warrior", 85, [("Ring 2", k[12])]), DEF4),
        case("faixa-frasco-real", real + "frasco mágico com `(46-50)% increased Amount Recovered` a 0,5",
             build("Warrior", 85, [("Flask 1", k[7])]), FLASK),
        case("faixa-conjunto-real", real + "luvas, escudo, os dois anéis, cinto e frasco juntos",
             build("Warrior", 85, [("Gloves", k[1]), ("Weapon 2", k[2]), ("Ring 1", k[5]), ("Ring 2", k[12]), ("Belt", k[11]), ("Flask 1", k[7])]), DEF4 + FLASK[:2]),
        case("faixa-sem-range", r + "linha com faixa e sem `{range:}`: vale o meio da faixa (main.defaultItemAffixQuality = 0,5)",
             build("Warrior", 60, [("Body Armour", pob("Rare", "Teste Faixa", "Colosseum Plate", LIFE + "+(80-99) to maximum Life",
                                                         "{tags:defences,armour}(101-110)% increased Armour", RES + "+(36-40)% to Lightning Resistance"))]), DEF4),
        case("faixa-extremos", r + "`{range:0}` e `{range:1}`: as pontas da faixa",
             build("Warrior", 60, [("Body Armour", pob("Rare", "Teste Faixa", "Colosseum Plate", LIFE + "{range:0}+(80-99) to maximum Life",
                                                         "{tags:defences,armour}{range:1}(101-110)% increased Armour", RES + "{range:1}+(36-40)% to Lightning Resistance",
                                                         FIRE + "{range:0}+(36-40)% to Fire Resistance"))]), DEF4),
        case("faixa-arredonda", r + "ponto que cai entre inteiros: 80 + 0,34 x 19 = 86,46 -> 86; 36 + 0,63 x 4 = 38,52 -> 39",
             build("Warrior", 60, [("Body Armour", pob("Rare", "Teste Faixa", "Colosseum Plate", LIFE + "{range:0.34}+(80-99) to maximum Life",
                                                         RES + "{range:0.63}+(36-40)% to Lightning Resistance", "{tags:attribute}{range:0.5}+(30-33) to Strength"))]), DEF4),
        case("faixa-negativa", r + "faixa que cruza o zero: `+(-15-15)%` a 0,2 dá -9% (o sinal + some)",
             build("Warrior", 60, [("Amulet", pob("Rare", "Teste Faixa", "Azure Amulet", "{range:0.2}+(-15-15)% to Chaos Resistance",
                                                    "{range:0.9}+(-15-15)% to Fire Resistance", quality=None))]), DEF4),
        case("faixa-valor-zero", r + "itemLib.isZeroValueLine: faixa que dá 0 não gera modificador (`+(0-12)` a 0 e `(-30-30)%` a 0,5)",
             build("Warrior", 60, [("Amulet", pob("Rare", "Teste Faixa", "Azure Amulet", "{range:0}+(0-12) to Strength",
                                                    "{range:0.5}(-30-30)% reduced Life Regeneration rate", LIFE + "{range:0.5}+(40-49) to maximum Life", quality=None))]), DEF4),
        case("faixa-decimal-regen", r + "formato per_minute_to_per_second: `(9.1-13) Life Regeneration per second` a 0,3 e a 0,77",
             build("Warrior", 60, [("Ring 1", pob("Rare", "Teste Faixa", "Ruby Ring", "{tags:flat_life_regen,resource,life}{range:0.3}(9.1-13) Life Regeneration per second", quality=None)),
                                   ("Ring 2", pob("Rare", "Teste Faixa Dois", "Ruby Ring", "{tags:flat_life_regen,resource,life}{range:0.77}(9.1-13) Life Regeneration per second", quality=None))]), DEF4),
        case("faixa-catalisador-vida", r + "getCatalystScalar (Classes/Item.lua): `Catalyst: Flesh` com 20% (padrão sem CatalystQuality) nas linhas com a tag life; a de resistência não muda",
             build("Warrior", 60, [("Ring 1", pob("Rare", "Teste Catalisador", "Ruby Ring", LIFE + "{range:0.5}+(80-99) to maximum Life", LIFE + "+33 to maximum Life",
                                                    RES + "{range:0.5}+(36-40)% to Lightning Resistance", head=("Catalyst: Flesh",), quality=None))]), DEF4),
        case("faixa-catalisador-qualidade-7", r + "catalisador com `CatalystQuality: 7`: 89 x 1,07 = 95,23 -> 95 (para baixo)",
             build("Warrior", 60, [("Ring 1", pob("Rare", "Teste Catalisador", "Ruby Ring", LIFE + "{range:0.5}+(80-99) to maximum Life",
                                                    "{tags:attribute}{range:1}+(30-33) to Strength", head=("Catalyst: Flesh", "CatalystQuality: 7"), quality=None))]), DEF4),
        case("faixa-catalisador-sem-tags", r + "catalisador sem `{tags:}` na linha: não escala",
             build("Warrior", 60, [("Ring 1", pob("Rare", "Teste Catalisador", "Ruby Ring", "{range:0.5}+(80-99) to maximum Life", "+33 to maximum Life",
                                                    head=("Catalyst: Flesh", "CatalystQuality: 20"), quality=None))]), DEF4),
        case("faixa-catalisador-unscalable", r + "linha com `{unscalable}` e linha com o sufixo ' - Unscalable Value': o catalisador não as escala",
             build("Warrior", 60, [("Ring 1", pob("Rare", "Teste Catalisador", "Ruby Ring", LIFE + "{unscalable}{range:0.5}+(80-99) to maximum Life",
                                                    LIFE + "+33 to maximum Life - Unscalable Value", LIFE + "+10 to maximum Life",
                                                    head=("Catalyst: Flesh", "CatalystQuality: 20"), quality=None))]), DEF4),
        case("faixa-corrupted-range", r + "`{corruptedRange:1.2}` (baseValueScalar): 90 x 1,2 = 108; com catalisador 20% por cima, 129",
             build("Warrior", 60, [("Ring 1", pob("Rare", "Teste Corrompido", "Ruby Ring", LIFE + "{corruptedRange:1.2}{range:0.5}+(80-100) to maximum Life", quality=None)),
                                   ("Ring 2", pob("Rare", "Teste Corrompido Dois", "Ruby Ring", LIFE + "{corruptedRange:1.2}{range:0.5}+(80-100) to maximum Life",
                                                  RES + "{corruptedRange:0.8}+40% to Lightning Resistance", head=("Catalyst: Flesh", "CatalystQuality: 20"), quality=None))]), DEF4),
        case("faixa-magnitude-explicita", r + "'increased Explicit Resistance Modifier magnitudes' (fim de ParseRaw) num item com `{range:}`: só as linhas explícitas com a tag resistance",
             build("Warrior", 60, [("Body Armour", pob("Rare", "Teste Magnitude", "Colosseum Plate", RES + "{range:0.5}+(36-40)% to Lightning Resistance",
                                                         FIRE + "+31% to Fire Resistance", LIFE + "{range:0.5}+(80-99) to maximum Life",
                                                         "{range:1}(20-30)% increased Explicit Resistance Modifier magnitudes"))]), DEF4),
        case("faixa-magnitude-sem-range", r + "a mesma linha de magnitude num item sem `{range:}` nem `Crafted:`: o PoB não a aplica",
             build("Warrior", 60, [("Body Armour", pob("Rare", "Teste Magnitude", "Colosseum Plate", RES + "+38% to Lightning Resistance",
                                                         FIRE + "+31% to Fire Resistance", "30% increased Explicit Resistance Modifier magnitudes"))]), DEF4),
        case("faixa-magnitude-crafted", r + "`Crafted: true` num raro liga as magnitudes mesmo sem `{range:}`",
             build("Warrior", 60, [("Body Armour", pob("Rare", "Teste Magnitude", "Colosseum Plate", RES + "+38% to Lightning Resistance",
                                                         FIRE + "+31% to Fire Resistance", "30% increased Explicit Resistance Modifier magnitudes",
                                                         head=("Crafted: true",)))]), DEF4),
        case("faixa-arma-local", r + "arma rara com faixas nos mods locais: dano físico `(5-8) to (10-14)`, % de dano e velocidade de ataque",
             build("Warrior", 30, [("Weapon 1", pob("Rare", "Teste Faixa", "Felled Greatclub", "{tags:damage,physical,attack}{range:0.3}Adds (5-8) to (10-14) Physical Damage",
                                                      "{tags:damage,physical,attack}{range:0.6}(40-60)% increased Physical Damage",
                                                      "{tags:attack,speed}{range:0.5}(10-15)% increased Attack Speed"))], BONE, enemy=True), HIT),
        case("faixa-arma-sem-qualidade", r + "a mesma arma sem a linha `Quality:` (colada: 20%) e sem `{range:}` (meio da faixa)",
             build("Warrior", 30, [("Weapon 1", pob("Rare", "Teste Faixa", "Felled Greatclub", "{tags:damage,physical,attack}Adds (5-8) to (10-14) Physical Damage",
                                                      "{tags:damage,physical,attack}(40-60)% increased Physical Damage", quality=None))], BONE, enemy=True), HIT),
    ]
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    files = {"33-itens4-qualidade.json": quality(), "33-itens4-faixas.json": ranges()}
    for name, cases in files.items():
        path = CALC / "oracle" / "cases" / name
        old = {c["name"]: c for c in json.loads(path.read_text(encoding="utf-8"))} if path.exists() else {}
        for c in cases:
            for keep in ("nota_extra", "tol", "abs", "esperado"):
                if keep in old.get(c["name"], {}):
                    c[keep] = old[c["name"]][keep]
        path.write_text("[\n" + ",\n".join(" " + json.dumps(c, ensure_ascii=False) for c in cases) + "\n]\n", encoding="utf-8")
        print(f"{path.relative_to(CALC)}: {len(cases)} casos")


if __name__ == "__main__":
    main()
