"""Gera oracle/cases/31-itens2-*.json: qualidade, requisitos de atributo, "+N to Level of all ... Skills", joias em
sockets da árvore, segundo conjunto de armas, frascos e charms ligados, "Allies in your Presence" e desarmado.

Config que só o motor lê (`useSecondWeaponSet`, `activeFlask<N>`, `activeCharm<N>`): o `oracle/parity.py` a leva ao
PoB pelo XML (tools/items/pob_extras.py). Uso: python calc/tools/items/make_cases2.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]

DEF = ["Str", "Dex", "Int", "Life", "Mana", "Spirit", "Armour", "Evasion", "EnergyShield",
       "FireResist", "ColdResist", "LightningResist", "ChaosResist", "BlockChance"]
REQ = ["ReqStr", "ReqDex", "ReqInt", "Str", "Dex", "Int"]


def req(*attrs: str) -> list[str]:
    """Só os requisitos que existem no caso: o PoB não escreve `Req<Attr>` quando nada exige o atributo."""
    return [f"Req{a}" for a in attrs] + ["Str", "Dex", "Int"]
HIT = ["ManaCost", "Speed", "HitChance", "CritChance", "CritMultiplier", "AverageDamage", "TotalDPS"]
MINION = ["Life", "TotalDPS", "AverageDamage", "Speed", "CritChance", "HitChance"]
UID = "Unique ID: calc-qualidade-do-texto"
# Caminho do início da classe até o socket de joia mais próximo (tools/items/tree_path.py).
WARRIOR_SOCKET = [3936, 13397, 1207, 38323, 22928, 27373, 53405, 16090, 50302, 63470, 9908, 15484]
SORC_SOCKET = [4739, 22419, 18407, 47555, 39886, 56935, 57710, 40783, 15358, 10320, 14548, 3443, 55180, 28544]


def item(rarity: str, base: str, *lines: str, name: str | None = None, quality: int | None = None, extra: tuple[str, ...] = (),
         implicits: tuple[str, ...] = ()) -> str:
    out = [f"Rarity: {rarity}"]
    if name:
        out.append(name)
    out += [base, "--------"]
    if quality is not None:
        out += [f"Quality: +{quality}% (augmented)", "--------"]
    out.append("Item Level: 80")
    out += list(extra)
    if implicits:
        out += ["--------"] + [f"{l} (implicit)" for l in implicits]
    if lines:
        out += ["--------"] + list(lines)
    return "\n".join(out) + "\n"


def build(cls: str, level: int, items=(), gems=None, passives=None, config=None, enemy: bool = False) -> dict:
    b: dict = {"class": cls, "level": level}
    if passives:
        b["passives"] = passives
    if items:
        b["items"] = [{"slot": s, "text": t} for s, t in items]
    if gems:
        b["skills"] = [{"gems": [{"name": n, "level": l, "quality": q} for n, l, q in group]} for group in gems]
        b["main"] = {"group": 1, "part": 1}
    cfg = dict(config or {})
    if enemy:
        cfg = {"enemyLevel": level, "enemyIsBoss": "None", **cfg}
    if cfg:
        b["config"] = cfg
    return b


def case(name: str, nota: str, b: dict, fields: list[str], minion: list[str] | None = None) -> dict:
    out = {"name": f"itens2-{name}", "nota": nota, "build": b, "fields": fields}
    if minion:
        out["minion_fields"] = minion
    return out


CLUB = item("Normal", "Felled Greatclub", quality=20)
CLUB1H = item("Normal", "Wooden Club", quality=20)
STAFF = item("Normal", "Gothic Quarterstaff", quality=20)


def quality() -> list[dict]:
    q = "ItemClass:NormaliseQuality (Classes/Item.lua): "
    return [
        case("qualidade-arma-q8-unique-id", q + "com `Unique ID:` a qualidade do texto (8%) vale no dano físico da arma",
             build("Warrior", 30, [("Weapon 1", item("Normal", "Felled Greatclub", quality=8, extra=(UID,)))], [[("Boneshatter", 8, 0)]], enemy=True), HIT),
        case("qualidade-arma-sem-linha-unique-id", q + "sem a linha `Quality:` e com `Unique ID:` a qualidade é 0",
             build("Warrior", 30, [("Weapon 1", item("Normal", "Felled Greatclub", extra=(UID,)))], [[("Boneshatter", 8, 0)]], enemy=True), HIT),
        case("qualidade-peito-q12-corrompido", q + "item corrompido fica com a qualidade do texto (12%)",
             build("Warrior", 60, [("Body Armour", item("Normal", "Colosseum Plate", quality=12) + "--------\nCorrupted\n")]), DEF),
        case("qualidade-peito-sem-linha-corrompido", q + "item corrompido sem a linha `Quality:` fica com 0",
             build("Warrior", 60, [("Body Armour", item("Normal", "Colosseum Plate") + "--------\nCorrupted\n")]), DEF),
        case("qualidade-peito-q12-espelhado", q + "item espelhado fica com a qualidade do texto (12%)",
             build("Warrior", 60, [("Body Armour", item("Normal", "Colosseum Plate", quality=12) + "--------\nMirrored\n")]), DEF),
        case("qualidade-peito-q25", q + "qualidade acima de 20% no texto vale como está, sem `Unique ID:`",
             build("Warrior", 60, [("Body Armour", item("Normal", "Colosseum Plate", quality=25))]), DEF),
        case("qualidade-escudo-q7-unique-id", q + "escudo com 7% e `Unique ID:` (armadura e bloqueio)",
             build("Warrior", 60, [("Weapon 1", CLUB1H), ("Weapon 2", item("Normal", "Stone Tower Shield", quality=7, extra=(UID,)))]), DEF),
    ]


def requirements() -> list[dict]:
    r = "requisitos de atributo (CalcPerform.lua, 'Process attribute requirements'): "
    heavy = item("Rare", "Colosseum Plate", "25% increased Attribute Requirements", "+30 to maximum Life", name="Teste Peso", quality=20)
    light = item("Rare", "Colosseum Plate", "20% reduced Attribute Requirements", "+30 to maximum Life", name="Teste Leve", quality=20)
    return [
        case("requisitos-nu", r + "sem item nem gem o PoB não escreve ReqStr/ReqDex/ReqInt", build("Warrior", 60), ["Str", "Dex", "Int"]),
        case("requisitos-arma-branca", r + "só a arma (Ruination Maul)", build("Warrior", 80, [("Weapon 1", item("Normal", "Ruination Maul", quality=20))]), req("Str")),
        case("requisitos-conjunto-branco", r + "arma, escudo, peito, luvas e botas brancos de atributos diferentes: vale o maior de cada",
             build("Warrior", 60, [("Weapon 1", CLUB1H), ("Weapon 2", item("Normal", "Stone Tower Shield", quality=20)),
                                   ("Body Armour", item("Normal", "Colosseum Plate", quality=20)),
                                   ("Gloves", item("Normal", "Vaal Gloves", quality=20)), ("Boots", item("Normal", "Sandsworn Sandals", quality=20)),
                                   ("Helmet", item("Normal", "Fierce Greathelm", quality=20))]), req("Str", "Int")),
        case("requisitos-peito-25-aumentado", r + "'25% increased Attribute Requirements' local", build("Warrior", 80, [("Body Armour", heavy)]), req("Str")),
        case("requisitos-peito-20-reduzido", r + "'20% reduced Attribute Requirements' local", build("Warrior", 80, [("Body Armour", light)]), req("Str")),
        case("requisitos-gem-spark-l15", r + "gem ativa: calcLib.getGemStatRequirement pelo nível exigido da gem",
             build("Sorceress", 60, gems=[[("Spark", 15, 0)]], enemy=True), req("Int")),
        case("requisitos-gem-boneshatter-l8-e-arma", r + "gem e arma: o maior dos dois",
             build("Warrior", 30, [("Weapon 1", CLUB)], [[("Boneshatter", 8, 0)]], enemy=True), req("Str")),
        case("requisitos-supports-por-cor", r + "cada support conta 5 do atributo da sua cor (fonte 'Support Gems')",
             build("Warrior", 30, [("Weapon 1", CLUB)], [[("Boneshatter", 8, 0), ("Brutality I", 1, 0), ("Martial Tempo", 1, 0), ("Rage I", 1, 0)]],
                   enemy=True), req("Str")),
        case("requisitos-dois-grupos", r + "gems de dois grupos ligados contam",
             build("Sorceress", 60, gems=[[("Spark", 15, 0), ("Controlled Destruction", 1, 0)], [("Frost Bomb", 12, 0), ("Magnified Area I", 1, 0)]], enemy=True), req("Int")),
    ]


def gem_levels() -> list[dict]:
    g = "'+N to Level of all ... Skills' (GemProperty; applyGemMods de CalcSetup.lua): "
    amulet = lambda *lines: item("Rare", "Crimson Amulet", *lines, name="Teste Nivel")  # noqa: E731
    spark = [[("Spark", 10, 0)]]
    bone = [[("Boneshatter", 8, 0)]]
    return [
        case("nivel-spell-amuleto", g + "+2 de spell no Spark", build("Sorceress", 60, [("Amulet", amulet("+2 to Level of all Spell Skills"))], spark, enemy=True), HIT),
        case("nivel-lightning-spell", g + "+3 de lightning spell no Spark (duas palavras)",
             build("Sorceress", 60, [("Amulet", amulet("+3 to Level of all Lightning Spell Skills"))], spark, enemy=True), HIT),
        case("nivel-cold-spell-nao-serve", g + "+3 de cold spell não muda o Spark",
             build("Sorceress", 60, [("Amulet", amulet("+3 to Level of all Cold Spell Skills"))], spark, enemy=True), HIT),
        case("nivel-melee-nao-serve-em-spell", g + "+2 de melee não muda o Spark",
             build("Sorceress", 60, [("Amulet", amulet("+2 to Level of all Melee Skills"))], spark, enemy=True), HIT),
        case("nivel-melee-boneshatter", g + "+2 de melee no Boneshatter (luvas)",
             build("Warrior", 40, [("Weapon 1", CLUB), ("Gloves", item("Rare", "Vaal Gloves", "+2 to Level of all Melee Skills", name="Teste Nivel", quality=20))],
                   bone, enemy=True), HIT),
        case("nivel-attack-boneshatter", g + "+3 de attack no Boneshatter (arma)",
             build("Warrior", 40, [("Weapon 1", item("Rare", "Felled Greatclub", "+3 to Level of all Attack Skills", name="Teste Nivel", quality=20))], bone, enemy=True), HIT),
        case("nivel-dois-itens-somam", g + "+2 de spell e +1 de lightning spell somam +3",
             build("Sorceress", 60, [("Amulet", amulet("+2 to Level of all Spell Skills")),
                                     ("Ring 1", item("Rare", "Ruby Ring", "+1 to Level of all Lightning Spell Skills", name="Teste Nivel"))], spark, enemy=True), HIT),
        case("nivel-todas-as-skills", g + "+1 em todas as skills",
             build("Sorceress", 60, [("Amulet", amulet("+1 to Level of all Skills"))], spark, enemy=True), HIT),
        case("nivel-minion", g + "+2 de minion no Wolf Pack: o nível do minion sobe com o da gem",
             build("Ranger", 60, [("Helmet", item("Rare", "Fierce Greathelm", "+2 to Level of all Minion Skills", name="Teste Nivel", quality=20))],
                   [[("Wolf Pack", 12, 0)]], enemy=True), ["Str"], MINION),
        case("nivel-nao-muda-o-requisito", g + "o requisito de atributo da gem não sobe com o bônus de nível (igual a requisitos-gem-spark-l15)",
             build("Sorceress", 60, [("Amulet", amulet("+2 to Level of all Spell Skills"))], [[("Spark", 15, 0)]], enemy=True), req("Int")),
    ]


def jewels() -> list[dict]:
    j = "joia em socket da árvore (slot `Jewel <nó>`, CalcSetup.lua): "
    ruby = item("Rare", "Ruby", "+10 to Strength", "15% increased Armour", "8% increased maximum Life", name="Teste Joia")
    dmg = item("Rare", "Ruby", "12% increased Melee Damage", "10% increased Global Physical Damage", "3% increased Attack Speed", name="Teste Joia")
    spell = item("Rare", "Sapphire", "12% increased Spell Damage", "10% increased Lightning Damage", "4% increased Cast Speed", name="Teste Joia")
    plate = ("Body Armour", item("Normal", "Colosseum Plate", quality=20))
    limited = item("Rare", "Ruby", "+10 to Strength", name="Teste Limite").replace("Item Level: 80", "Item Level: 80\nLimited to: 1")
    return [
        case("joia-socket-alocado", j + "socket alocado: os mods valem", build("Warrior", 60, [plate, ("Jewel 15484", ruby)], passives=WARRIOR_SOCKET), DEF),
        case("joia-socket-nao-alocado", j + "socket não alocado: a joia não vale",
             build("Warrior", 60, [plate, ("Jewel 15484", ruby)], passives=WARRIOR_SOCKET[:-1]), DEF),
        case("joia-dano-melee", j + "dano melee, físico e velocidade de ataque no Boneshatter (sem ManaCost: o nó 16090 do caminho mexe no custo, "
             "assunto da árvore e do ataque, não da joia)",
             build("Warrior", 60, [("Weapon 1", CLUB), ("Jewel 15484", dmg)], [[("Boneshatter", 12, 0)]], WARRIOR_SOCKET, enemy=True), [f for f in HIT if f != "ManaCost"]),
        case("joia-dano-spell", j + "Sapphire com dano de spell, lightning e cast speed no Spark",
             build("Sorceress", 60, [("Jewel 28544", spell)], [[("Spark", 12, 0)]], SORC_SOCKET, enemy=True), HIT),
        case("joia-arvore-sem-joia", j + "o mesmo caminho sem joia (controle)", build("Warrior", 60, [plate], passives=WARRIOR_SOCKET), DEF),
        case("joia-limited-to-1", j + "`Limited to: 1` com uma joia só: vale", build("Warrior", 60, [plate, ("Jewel 15484", limited)], passives=WARRIOR_SOCKET), DEF),
    ]


def weapon_sets() -> list[dict]:
    w = "conjuntos de armas (env.weaponSet, CalcSetup.lua): "
    strong = item("Rare", "Felled Greatclub", "Adds 20 to 30 Physical Damage", "+25 to Strength", name="Teste Set", quality=20)
    shield = item("Normal", "Stone Tower Shield", quality=20)
    bone = [[("Boneshatter", 8, 0)]]
    return [
        case("set1-ignora-swap", w + "conjunto 1 em uso: as armas `Swap` não contam",
             build("Warrior", 40, [("Weapon 1", CLUB), ("Weapon 1 Swap", strong)], bone, enemy=True), HIT + ["Str"]),
        case("set2-usa-swap", w + "conjunto 2 em uso: `Weapon 1 Swap` vira a arma e a do conjunto 1 sai",
             build("Warrior", 40, [("Weapon 1", CLUB), ("Weapon 1 Swap", strong)], bone, config={"useSecondWeaponSet": True}, enemy=True), HIT + ["Str"]),
        case("set2-escudo-no-swap", w + "conjunto 2 com maça e escudo: o escudo só conta no conjunto 2",
             build("Warrior", 60, [("Weapon 1", CLUB), ("Weapon 1 Swap", CLUB1H), ("Weapon 2 Swap", shield)], bone, config={"useSecondWeaponSet": True}, enemy=True),
             DEF + HIT),
        case("set1-escudo-no-swap", w + "o mesmo com o conjunto 1 em uso: sem escudo",
             build("Warrior", 60, [("Weapon 1", CLUB), ("Weapon 1 Swap", CLUB1H), ("Weapon 2 Swap", shield)], bone, enemy=True), DEF + HIT),
        case("set2-vazio-desarmado", w + "conjunto 2 sem arma: desarmado, a arma do conjunto 1 (com +25 Strength) não conta. O PoB escolhe o conjunto "
             "pelo grupo principal (GetSocketGroupWeaponSet), por isso o caso tem uma skill",
             build("Sorceress", 60, [("Weapon 1", strong)], [[("Spark", 10, 0)]], config={"useSecondWeaponSet": True}, enemy=True), DEF + ["AverageDamage"]),
        case("set2-requisito-da-arma-do-swap", w + "o requisito de atributo vem da arma do conjunto em uso",
             build("Warrior", 80, [("Weapon 1", CLUB), ("Weapon 1 Swap", item("Normal", "Ruination Maul", quality=20))], bone,
                   config={"useSecondWeaponSet": True}, enemy=True), req("Str")),
    ]


def flasks_charms() -> list[dict]:
    f = "frascos e charms (mergeFlasks/mergeCharms, CalcPerform.lua): "
    belt = lambda n: item("Normal", "Heavy Belt", implicits=(f"Has {n} Charm Slot" + ("s" if n > 1 else ""), "25% increased Stun Threshold"))  # noqa: E731
    ruby, sapphire, topaz = (item("Normal", f"{c} Charm") for c in ("Ruby", "Sapphire", "Topaz"))
    amethyst = item("Normal", "Amethyst Charm")
    flask = item("Normal", "Ultimate Life Flask")
    mana = item("Normal", "Ultimate Mana Flask")
    ring = item("Rare", "Ruby Ring", "+15% to Chaos Resistance during any Flask Effect", name="Teste Frasco")
    amulet = item("Rare", "Crimson Amulet", "30% increased Movement Speed while you have an active Charm", "12% increased Damage while you have an active Charm",
                  name="Teste Charm")
    res = DEF + ["CharmLimit"]
    return [
        case("charm-desligado", f + "charm equipado e desligado: nada", build("Warrior", 60, [("Belt", belt(1)), ("Charm 1", ruby)]), res),
        case("charm-ruby-ligado", f + "Ruby Charm ligado: +25% de resistência a fogo",
             build("Warrior", 60, [("Belt", belt(1)), ("Charm 1", ruby)], config={"activeCharm1": True}), res),
        case("charm-sem-cinto", f + "charm ligado sem cinto: CharmLimit 0, não vale",
             build("Warrior", 60, [("Charm 1", ruby)], config={"activeCharm1": True}), res),
        case("charm-limite-1-dois-ligados", f + "dois ligados e um slot no cinto: só o primeiro vale",
             build("Warrior", 60, [("Belt", belt(1)), ("Charm 1", sapphire), ("Charm 2", topaz)], config={"activeCharm1": True, "activeCharm2": True}), res),
        case("charm-tres-ligados", f + "três slots, três charms ligados (fogo, frio, caos)",
             build("Warrior", 60, [("Belt", belt(3)), ("Charm 1", ruby), ("Charm 2", sapphire), ("Charm 3", amethyst)],
                   config={"activeCharm1": True, "activeCharm2": True, "activeCharm3": True}), res),
        case("charm-dois-iguais", f + "dois Ruby Charm ligados: o efeito conta uma vez",
             build("Warrior", 60, [("Belt", belt(2)), ("Charm 1", ruby), ("Charm 2", ruby)], config={"activeCharm1": True, "activeCharm2": True}), res),
        case("charm-condicao-usingcharm", f + "'while you have an active Charm' com um charm ligado (dano do Boneshatter)",
             build("Warrior", 40, [("Weapon 1", CLUB), ("Belt", belt(1)), ("Charm 1", ruby), ("Amulet", amulet)], [[("Boneshatter", 8, 0)]],
                   config={"activeCharm1": True}, enemy=True), HIT + ["FireResist"]),
        case("frasco-desligado", f + "frasco equipado e desligado: 'during any Flask Effect' não vale",
             build("Warrior", 60, [("Flask 1", flask), ("Ring 1", ring)]), DEF),
        case("frasco-vida-ligado", f + "frasco de vida ligado: condição UsingFlask",
             build("Warrior", 60, [("Flask 1", flask), ("Ring 1", ring)], config={"activeFlask1": True}), DEF),
        case("frasco-mana-ligado", f + "frasco de mana ligado no slot 2: condição UsingFlask",
             build("Warrior", 60, [("Flask 2", mana), ("Ring 1", ring)], config={"activeFlask2": True}), DEF),
    ]


def allies() -> list[dict]:
    a = "'Allies in your Presence ...' (ExtraAura onlyAllies, CalcPerform.lua): nada para o jogador, vale no minion. "
    sceptre = lambda *lines: item("Rare", "Rattling Sceptre", *lines, name="Teste Aliados")  # noqa: E731
    wolf = [[("Wolf Pack", 12, 0)]]
    return [
        case("aliados-sem-item", a + "controle sem item", build("Ranger", 60, gems=wolf, enemy=True), ["Life", "Spirit"], MINION),
        case("aliados-dano", a + "40% increased Damage",
             build("Ranger", 60, [("Weapon 1", sceptre("Allies in your Presence deal 40% increased Damage"))], wolf, enemy=True), ["Life", "Spirit"], MINION),
        case("aliados-velocidade-ataque", a + "12% increased Attack Speed",
             build("Ranger", 60, [("Weapon 1", sceptre("Allies in your Presence have 12% increased Attack Speed"))], wolf, enemy=True), ["Life", "Spirit"], MINION),
        case("aliados-dano-adicionado", a + "Adds 10 to 16 Physical Damage (ataques)",
             build("Ranger", 60, [("Weapon 1", sceptre("Allies in your Presence deal 10 to 16 added Attack Physical Damage"))], wolf, enemy=True),
             ["Life", "Spirit"], MINION),
        case("aliados-critico", a + "25% increased Critical Hit Chance",
             build("Ranger", 60, [("Weapon 1", sceptre("Allies in your Presence have 25% increased Critical Hit Chance"))], wolf, enemy=True),
             ["Life", "Spirit"], MINION),
        case("aliados-nao-vale-no-jogador", a + "o jogador com Boneshatter não ganha o dano dos aliados",
             build("Warrior", 40, [("Weapon 1", CLUB), ("Amulet", item("Rare", "Crimson Amulet", "Allies in your Presence deal 40% increased Damage", name="Teste Aliados"))],
                   [[("Boneshatter", 8, 0)]], enemy=True), HIT),
    ]


def unarmed() -> list[dict]:
    u = "desarmado (unarmedWeaponData, Modules/Data.lua; CalcSetup.lua weaponData1): "
    ring = item("Rare", "Ruby Ring", "Adds 5 to 9 Physical Damage to Attacks", "+60 to Accuracy Rating", name="Teste Soco")
    return [
        case("desarmado-concoction-anel", u + "Explosive Concoction sem arma com dano adicionado e precisão de anel",
             build("Ranger", 40, [("Ring 1", ring)], [[("Explosive Concoction", 8, 0)]], enemy=True), HIT),
        case("desarmado-concoction-monk", u + "Explosive Concoction no Monk (PhysicalMax de desarmado diferente)",
             build("Monk", 40, gems=[[("Explosive Concoction", 8, 0)]], enemy=True), HIT),
        case("desarmado-concoction-ranger", u + "Explosive Concoction sem arma", build("Ranger", 40, gems=[[("Explosive Concoction", 8, 0)]], enemy=True), HIT),
        case("desarmado-concoction-warrior", u + "o desarmado muda com a classe (Warrior)",
             build("Warrior", 40, gems=[[("Explosive Concoction", 8, 0)]], enemy=True), HIT),
        case("desarmado-so-escudo", u + "só um escudo na mão secundária: Weapon 1 segue desarmado",
             build("Ranger", 40, [("Weapon 2", item("Normal", "Stone Tower Shield", quality=20))], [[("Explosive Concoction", 8, 0)]], enemy=True),
             HIT + ["BlockChance"]),
    ]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    files = {"31-itens2-qualidade.json": quality(), "31-itens2-requisitos.json": requirements(), "31-itens2-nivel-de-gem.json": gem_levels(),
             "31-itens2-joias.json": jewels(), "31-itens2-conjunto-de-armas.json": weapon_sets(), "31-itens2-frascos-charms.json": flasks_charms(),
             "31-itens2-aliados.json": allies(), "31-itens2-desarmado.json": unarmed()}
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
