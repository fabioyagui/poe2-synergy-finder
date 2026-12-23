"""Gera oracle/cases/32-itens3-raio.json: joias de raio em sockets da árvore (Time-Lost, unique com `Radius:`, anel
"Variable", "Upgrades Radius to", raio aumentado das Time-Lost não únicas, duas joias com raios que se cruzam).

As builds são pequenas: o caminho do início da classe até o socket e os nós pequenos e notáveis ligados a ele dentro
do raio Very Large (do `jewel_radius` de itemmap.json). O gabarito vem do PoB pelo `oracle/parity.py`.
Uso: python calc/tools/items/make_cases3.py
"""
from __future__ import annotations

import collections
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
sys.path.insert(0, str(HERE))
import tree_path  # noqa: E402
from make_cases2 import DEF, HIT, build, item  # noqa: E402

TREE = tree_path.load_tree()
NODES = {int(k): v for k, v in TREE["nodes"].items() if str(k).lstrip("-").isdigit()}
LINKS: dict[int, set[int]] = collections.defaultdict(set)
for _nid, _node in NODES.items():
    for _c in _node.get("connections", []):
        LINKS[_nid].add(int(_c["id"]))
        LINKS[int(_c["id"])].add(_nid)
PASSIVES = {p["id"]: p for p in json.loads((CALC / "gamedata" / "1.0" / "passives.json").read_text(encoding="utf-8"))}
RADIUS = json.loads((CALC / "gamedata" / "1.0" / "itemmap.json").read_text(encoding="utf-8"))["jewel_radius"]
VERY_LARGE = RADIUS["radii"][3]["outer_squared"]


def alloc(cls: str, sockets: list[int]) -> list[int]:
    """Caminho até cada socket mais os nós pequenos e notáveis ligados, dentro do raio Very Large de algum deles."""
    out: list[int] = []
    near: set[int] = set()
    for s in sockets:
        out += [n for n in tree_path.path_to(cls, s, TREE) if n not in out]
        near |= {n for n, d in RADIUS["sockets"][str(s)] if d <= VERY_LARGE}
    grew = True
    while grew:
        grew = False
        for n in list(out):
            for m in sorted(LINKS[n]):
                p = PASSIVES.get(m)
                if m in out or m not in near or p is None or p["kind"] not in ("small", "notable") or p.get("ascendancy"):
                    continue
                out.append(m)
                grew = True
    return out


def ascendancy_path(name: str, target: int) -> list[int]:
    """Do início da ascendência até o nó, por dentro dela."""
    start = next(nid for nid, n in NODES.items() if n.get("ascendancyName") == name and n.get("isAscendancyStart"))
    seen, queue = {start: None}, collections.deque([start])
    while queue:
        cur = queue.popleft()
        if cur == target:
            path = []
            while cur != start:
                path.append(cur)
                cur = seen[cur]
            return path[::-1]
        for nxt in sorted(LINKS[cur]):
            if nxt not in seen and NODES[nxt].get("ascendancyName") == name:
                seen[nxt] = cur
                queue.append(nxt)
    raise SystemExit(f"sem caminho na ascendência {name} até {target}")


def jewel(base: str, radius: str | None, *lines: str, rarity: str = "Rare", name: str = "Teste Raio", corrupted: bool = False) -> str:
    out = [f"Rarity: {rarity}", name, base, "--------"]
    if radius:
        out += [f"Radius: {radius}", "--------"]
    out += ["Item Level: 80", "--------", *lines]
    if corrupted:
        out += ["--------", "Corrupted"]
    return "\n".join(out) + "\n"


STAFF = item("Normal", "Wrapped Quarterstaff", quality=20)
CLUB = item("Normal", "Felled Greatclub", quality=20)
FIELDS = DEF + HIT + ["ManaRegenRecovery", "LifeRegenRecovery"]
MONK_SOCKET, MONK_SOCKET2 = 32671, 25809
WARRIOR_SOCKET = 15484
SORC_SOCKET = 28544


def monk(jewels: list[tuple[int, str]], sockets: list[int] | None = None) -> dict:
    return build("Monk", 60, [("Weapon 1", STAFF)] + [(f"Jewel {s}", t) for s, t in jewels], gems=[[("Falling Thunder", 13, 0)]],
                 passives=alloc("Monk", sockets or [MONK_SOCKET]), enemy=True)


def case(name: str, nota: str, b: dict, fields: list[str] = FIELDS) -> dict:
    return {"name": f"itens3-raio-{name}", "nota": nota, "build": b, "fields": fields}


def cases() -> list[dict]:
    src = "joia de raio (ModParser.lua jewelOtherFuncs, CalcSetup.lua buildModListForNode): "
    grant_small = ["Small Passive Skills in Radius also grant 3% increased Evasion Rating", "Small Passive Skills in Radius also grant 2% increased Attack Damage"]
    grant_notable = ["Notable Passive Skills in Radius also grant +7% to Fire Resistance", "Notable Passive Skills in Radius also grant 2% increased Attack Speed with Quarterstaves"]
    out = [
        case("sem-joia", src + "a mesma árvore sem joia, para comparar", monk([])),
        case("small-also-grant", src + "Time-Lost rara, Radius: Medium; cada nó pequeno alocado no raio dá as duas linhas",
             monk([(MONK_SOCKET, jewel("Time-Lost Emerald", "Medium", *grant_small))])),
        case("notable-also-grant", src + "Time-Lost rara, Radius: Large; cada notável alocado no raio dá as duas linhas",
             monk([(MONK_SOCKET, jewel("Time-Lost Emerald", "Large", *grant_notable))])),
        case("efeito-small", src + "20% increased Effect of Small Passive Skills in Radius (JewelSmallPassiveSkillEffect), Radius: Large",
             monk([(MONK_SOCKET, jewel("Time-Lost Sapphire", "Large", "20% increased Effect of Small Passive Skills in Radius"))])),
        case("efeito-notable", src + "25% increased Effect of Notable Passive Skills in Radius (JewelNotablePassiveSkillEffect), Radius: Large",
             monk([(MONK_SOCKET, jewel("Time-Lost Sapphire", "Large", "25% increased Effect of Notable Passive Skills in Radius"))])),
        case("efeito-escala-o-also-grant", src + "o efeito aumentado também escala os mods que a própria joia dá ao nó (ScaleAddList na lista inteira)",
             monk([(MONK_SOCKET, jewel("Time-Lost Sapphire", "Very Large", *grant_small, *grant_notable, "24% increased Effect of Small Passive Skills in Radius",
                                       "30% increased Effect of Notable Passive Skills in Radius"))])),
        case("mods-proprios", src + "os mods comuns da joia valem como em qualquer joia; os de raio só nos nós",
             monk([(MONK_SOCKET, jewel("Time-Lost Ruby", "Small", "+10 to Dexterity", "8% increased maximum Life", grant_small[0]))])),
        case("upgrades-radius", src + "Upgrades Radius to Large (timeLostJewelRadiusOverride) vence o `Radius: Small`; a linha "
             "\"25% reduced Effect of Small Passive Skills in Radius\" o PoB não lê (sobra texto) e fica sem efeito",
             monk([(MONK_SOCKET, jewel("Time-Lost Emerald", "Small", "Upgrades Radius to Large", "25% reduced Effect of Small Passive Skills in Radius", *grant_small))])),
        case("anel-variable", src + "Radius: Variable + Only affects Passives in Large Ring (jewelData.radiusIndex 10): só o anel, não o miolo",
             monk([(MONK_SOCKET, jewel("Time-Lost Emerald", "Variable", "Only affects Passives in Large Ring", *grant_small, *grant_notable))])),
        case("base-comum-com-raio", src + "joia que não é Time-Lost com `Radius:` (o caminho sem cache de buildModListForNode)",
             monk([(MONK_SOCKET, jewel("Emerald", "Large", *grant_small, *grant_notable, "20% increased Effect of Small Passive Skills in Radius"))])),
        case("unique-against-the-darkness", src + "Against the Darkness (Time-Lost Diamond unique, Radius: Small)",
             monk([(MONK_SOCKET, jewel("Time-Lost Diamond", "Small", "Notable Passive Skills in Radius also grant +7% to Fire Resistance",
                                       "Small Passive Skills in Radius also grant 1% increased maximum Life", rarity="Unique", name="Against the Darkness"))])),
        case("socket-nao-alocado", src + "socket fora da árvore alocada: a joia não vale",
             build("Monk", 60, [("Weapon 1", STAFF), (f"Jewel {MONK_SOCKET}", jewel("Time-Lost Emerald", "Very Large", *grant_small, *grant_notable))],
                   gems=[[("Falling Thunder", 13, 0)]], passives=[n for n in alloc("Monk", [MONK_SOCKET]) if n != MONK_SOCKET], enemy=True)),
    ]
    for size in ("Small", "Medium", "Large", "Very Large"):
        out.append(case(f"tamanho-{size.lower().replace(' ', '-')}", src + f"Radius: {size}: quem está no raio (PassiveTree.lua, nodesInRadius)",
                        monk([(MONK_SOCKET, jewel("Time-Lost Emerald", size, *grant_small, *grant_notable))])))
    two = [MONK_SOCKET, MONK_SOCKET2]
    a = jewel("Time-Lost Emerald", "Very Large", grant_small[0], grant_notable[0], "20% increased Effect of Small Passive Skills in Radius", name="Teste Raio A")
    b = jewel("Time-Lost Sapphire", "Very Large", "Small Passive Skills in Radius also grant 3% increased maximum Energy Shield",
              "Notable Passive Skills in Radius also grant +7% to Cold Resistance", "10% increased Effect of Small Passive Skills in Radius", name="Teste Raio B")
    c = jewel("Emerald", "Very Large", "Small Passive Skills in Radius also grant 3% increased maximum Energy Shield",
              "Notable Passive Skills in Radius also grant +7% to Cold Resistance", "10% increased Effect of Small Passive Skills in Radius", name="Teste Raio C")
    out += [
        case("duas-sem-joia", src + "a árvore dos dois sockets sem joia, para comparar", monk([], two)),
        case("duas-time-lost-cruzadas", src + "duas Time-Lost com raios que se cruzam: no nó dos dois raios vale só a primeira (o `break`)",
             monk([(MONK_SOCKET, a), (MONK_SOCKET2, b)], two)),
        case("duas-time-lost-cruzadas-invertidas", src + "as mesmas joias com os sockets trocados", monk([(MONK_SOCKET, b), (MONK_SOCKET2, a)], two)),
        case("time-lost-e-comum-cruzadas", src + "uma Time-Lost e uma joia comum com raio, raios cruzados", monk([(MONK_SOCKET, a), (MONK_SOCKET2, c)], two)),
        case("comum-e-time-lost-cruzadas", src + "as mesmas com os sockets trocados", monk([(MONK_SOCKET, c), (MONK_SOCKET2, a)], two)),
    ]
    # Titan: Hulking Form (50% increased effect of Small Passive Skills) soma com o efeito da joia.
    titan = alloc("Warrior", [WARRIOR_SOCKET]) + ascendancy_path("Titan", 30115)
    wfields = DEF + HIT + ["LifeRegenRecovery"]
    wj = jewel("Time-Lost Ruby", "Large", "Small Passive Skills in Radius also grant 3% increased Armour", "20% increased Effect of Small Passive Skills in Radius",
               "Notable Passive Skills in Radius also grant 5% increased Life Regeneration rate")
    def warrior(jewels):
        b = build("Warrior", 60, [("Weapon 1", CLUB), ("Body Armour", item("Normal", "Colosseum Plate", quality=20))] + jewels,
                  gems=[[("Armour Breaker", 9, 0)]], passives=titan, enemy=True)
        b["ascendancy"] = "Titan"
        return b
    out += [
        case("titan-sem-joia", src + "Titan com Hulking Form, sem joia", warrior([]), wfields),
        case("titan-hulking-form-mais-joia", src + "Hulking Form (árvore) + efeito da joia somam nos nós pequenos do raio (incSmallPassiveSkill + localSmallIncEffect)",
             warrior([(f"Jewel {WARRIOR_SOCKET}", wj)]), wfields),
    ]
    # Disciple of Varashta: Baryanic Leylines (Non-Unique Time-Lost Jewels have 40% increased radius).
    sorc = alloc("Sorceress", [SORC_SOCKET]) + ascendancy_path("Disciple of Varashta", 36891)
    sfields = DEF + ["ManaRegenRecovery"]
    sgrant = ["Small Passive Skills in Radius also grant 3% increased maximum Energy Shield", "Notable Passive Skills in Radius also grant +7% to Lightning Resistance",
              "Small Passive Skills in Radius also grant 2% increased Mana Regeneration Rate"]
    def sorceress(jewels, asc=True):
        b = build("Sorceress", 60, [("Body Armour", item("Normal", "Feathered Robe", quality=20))] + jewels,
                  passives=sorc if asc else alloc("Sorceress", [SORC_SOCKET]))
        if asc:
            b["ascendancy"] = "Disciple of Varashta"
        return b
    for size in ("Small", "Medium"):
        s = size.lower()
        out += [
            case(f"leylines-sem-o-no-{s}", src + f"Time-Lost rara Radius: {size} sem Baryanic Leylines", sorceress([(f"Jewel {SORC_SOCKET}", jewel("Time-Lost Sapphire", size, *sgrant))], asc=False), sfields),
            case(f"leylines-{s}", src + f"Baryanic Leylines: Time-Lost não única passa de {size} para o raio aumentado (data.resolveTimeLostRadiusIndex)",
                 sorceress([(f"Jewel {SORC_SOCKET}", jewel("Time-Lost Sapphire", size, *sgrant))]), sfields),
        ]
    out.append(case("leylines-unique-nao-aumenta", src + "Baryanic Leylines não aumenta o raio de Time-Lost unique",
                    sorceress([(f"Jewel {SORC_SOCKET}", jewel("Time-Lost Diamond", "Small", *sgrant, rarity="Unique", name="Against the Darkness"))]), sfields))
    return out


def scale_cases() -> list[dict]:
    """Linhas de item com `PercentStat` e `limitTotal` (`ItemMapEntry::scale`) e com teto `upper` em condição."""
    src = "Mod::scale em linha de item (tags PercentStat / limitTotal do PoB, Classes/ModStore.lua EvalMod): "
    thresholds = ["StunThreshold", "AilmentThreshold", "Life", "Mana", "EnergyShield", "Evasion", "Armour"]
    onkill = ["LifeOnKill", "ManaOnKill", "EnergyShieldOnKill", "Life", "Mana", "EnergyShield"]
    robe = lambda *lines: item("Rare", "Feathered Robe", *lines, name="Teste Escala", quality=20)  # noqa: E731
    vest = lambda *lines: item("Rare", "Hermit Garb", *lines, name="Teste Escala", quality=20)  # noqa: E731
    ring = lambda *lines: item("Rare", "Iron Ring", *lines, name="Teste Anel")  # noqa: E731

    def c(name: str, nota: str, b: dict, fields: list[str]) -> dict:
        return {"name": f"itens3-escala-{name}", "nota": src + nota, "build": b, "fields": fields}

    def monk(*items: tuple[str, str]) -> dict:
        return build("Monk", 60, [("Weapon 1", STAFF), *items], gems=[[("Falling Thunder", 13, 0)]], enemy=True)
    def warrior(*items: tuple[str, str]) -> dict:
        # `<Recurso>OnKill` é escrito pelo cálculo da skill (CalcOffence.lua): o caso precisa de uma.
        return build("Warrior", 60, [("Weapon 1", CLUB), *items], gems=[[("Armour Breaker", 9, 0)]], enemy=True)
    return [
        c("es-no-stun-threshold", "Add 20% of maximum Energy Shield to your Stun Threshold",
          build("Sorceress", 60, [("Body Armour", robe("+80 to maximum Energy Shield", "Add 20% of maximum Energy Shield to your Stun Threshold"))]), thresholds),
        c("es-no-ailment-threshold", "Add 15% of maximum Energy Shield to your Ailment Threshold",
          build("Sorceress", 60, [("Body Armour", robe("+80 to maximum Energy Shield", "Add 15% of maximum Energy Shield to your Ailment Threshold"))]), thresholds),
        c("evasion-no-ailment-threshold", "Gain 10% of Evasion Rating as extra Ailment Threshold",
          build("Ranger", 60, [("Body Armour", vest("+120 to Evasion Rating", "Gain 10% of Evasion Rating as extra Ailment Threshold"))]), thresholds),
        c("recupera-ao-matar", "Recover 2% of maximum Life / 3% of maximum Mana on Kill em anéis",
          warrior(("Ring 1", ring("Recover 2% of maximum Life on Kill", "+60 to maximum Life")), ("Ring 2", ring("Recover 3% of maximum Mana on Kill"))), onkill),
        c("perde-ao-matar", "Lose 2% of maximum Life on Kill (valor negativo com PercentStat)",
          warrior(("Ring 1", ring("Lose 2% of maximum Life on Kill"))), onkill),
        c("dano-da-vida", "Attacks have added Physical damage equal to 3% of maximum Life",
          monk(("Ring 1", ring("Attacks have added Physical damage equal to 3% of maximum Life", "+80 to maximum Life"))), DEF + HIT),
        c("limit-total-abaixo-do-teto", "4% increased Attack Speed per 25 Dexterity, up to a maximum of 40%: abaixo do teto",
          monk(("Ring 1", ring("4% increased Attack Speed per 25 Dexterity, up to a maximum of 40%"))), DEF + HIT),
        c("limit-total-no-teto", "a mesma linha com teto de 8% e +60 de Dexterity: o teto corta o valor já multiplicado",
          monk(("Ring 1", ring("4% increased Attack Speed per 25 Dexterity, up to a maximum of 8%", "+60 to Dexterity"))), DEF + HIT),
        c("limit-total-velocidade-por-evasion", "1% increased Movement Speed per 600 Evasion Rating, up to 75% (Queen of the Forest)",
          build("Ranger", 60, [("Body Armour", vest("+900 to Evasion Rating", "1% increased Movement Speed per 600 Evasion Rating, up to 75%"))]),
          ["Evasion", "MovementSpeedMod", "EffectiveMovementSpeedMod"]),
    ]


def point_cases() -> list[dict]:
    """Nós que só mexem na conta de pontos ou de conjuntos de armas (`readlog::EXCEPTIONS`): o painel não muda."""
    src = "nó sem efeito no cálculo (Calcs.lua:577-579 só somam em output.ExtraPoints / PassivePointsToWeaponSetPoints; ItemsTab.lua:1710): "
    out = []
    for name, cls, asc, node, what in (
        ("extra-points", "Ranger", "Pathfinder", 12183, "Grants 1 Passive Skill Point (ExtraPoints)"),
        ("pontos-para-conjunto-de-armas", "Mercenary", "Witchhunter", 8272, "100 Passive Skill Points become Weapon Set Skill Points"),
        ("conjunto-de-armas-adicional", "Duelist", "Master at Arms", 50042, "Gain an additional Weapon Set + 6 Passive Skill Points become Weapon Set Skill Points"),
    ):
        path = ascendancy_path(asc, node)
        for suffix, nodes in (("sem-o-no", path[:-1]), ("com-o-no", path)):
            b = build(cls, 60, [("Body Armour", item("Normal", "Colosseum Plate", quality=20))], passives=nodes)
            b["ascendancy"] = asc
            out.append({"name": f"nucleo3-{name}-{suffix}", "nota": src + what + f"; {asc}, caminho da ascendência {'até' if suffix == 'com-o-no' else 'antes de'} {node}",
                        "build": b, "fields": DEF + ["StunThreshold", "AilmentThreshold", "EffectiveMovementSpeedMod"]})
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    for name, out in (("32-itens3-raio.json", cases()), ("32-itens3-escala.json", scale_cases()), ("13-nucleo3-pontos.json", point_cases())):
        path = CALC / "oracle" / "cases" / name
        path.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"{path.relative_to(CALC)}: {len(out)} casos")


if __name__ == "__main__":
    main()
