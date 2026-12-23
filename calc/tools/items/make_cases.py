"""Gera oracle/cases/30-itens-*.json a partir de `test_items.py`: personagens vestindo itens, para o teste de
gabarito (`python oracle/parity.py`) comparar atributos, vida, mana, Spirit, defesas, resistências e bloqueio.

Cuidado com a qualidade: o laboratório do Finder cola o item pelo caminho "colar item" do PoB, que roda
`NormaliseQuality` de novo e sobe para 20% a qualidade de item não corrompido, não espelhado, sem `Unique ID:` e com
menos de 20% (sem a linha `Quality:` conta 0). Caso que precisa de outra qualidade leva `Unique ID:` no texto.
Os itens de teste já vêm com 20% (ou sem qualidade na base); os copiados do jogo com outra qualidade ganham um caso
"como copiado" (pode divergir por isso, dito na nota) e um caso com a qualidade trocada por 20%.

As notas escritas à mão num caso (`nota_extra`) são preservadas ao gerar de novo. Uso: python calc/tools/items/make_cases.py
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
sys.path.insert(0, str(HERE))
import test_items  # noqa: E402

FIELDS = ["Str", "Dex", "Int", "Life", "Mana", "Spirit", "Armour", "Evasion", "EnergyShield", "Ward",
          "FireResist", "ColdResist", "LightningResist", "ChaosResist", "BlockChance"]


def q20(text: str) -> str:
    """Qualidade 20% no texto (formato do jogo ou do PoB); acrescenta a linha se a peça não mostra qualidade."""
    if re.search(r"^Quality: ", text, flags=re.M):
        return re.sub(r"^Quality: .*$", "Quality: +20% (augmented)", text, flags=re.M)
    lines = text.split("\n")
    at = next((i for i, l in enumerate(lines) if l.startswith("Item Level:")), None)
    if at is None:
        return text
    return "\n".join(lines[:at] + ["Quality: +20% (augmented)"] + lines[at:])


# Casos que não fecham, com o motivo (entra no fim da nota).
OPEN = {
    "itens-squire-4-irongrasp-q20": "NÃO FECHA (Life): Iron Grip e Iron Will dão a flag NoStrBonusToLife, que o item entrega, mas o módulo de "
                                    "atributos do jogador (calc-base) ainda não tira a vida da Strength com ela.",
    "itens-conjunto-squire-no-jogador-q20": "NÃO FECHA (Life): mesmo motivo do Irongrasp (NoStrBonusToLife não é lida em calc-base).",
    "itens-knight-2-behemoth-breaker": "NÃO FECHA (LightningResist): 'Grants Skill: Level 18 Purity of Lightning' é skill concedida por item "
                                       "(ExtraSkill LIST no PoB), que o motor ainda não cria; a linha sai em unmodelled.",
    "itens-knight-11-oblivion-cord": "NÃO FECHA (LightningResist): 'Grants Skill: Purity of Lightning', skill concedida por item, não criada.",
    "itens-conjunto-knight-xml-warrior-l90": "NÃO FECHA (LightningResist): Purity of Lightning concedida por item não é criada (e os outros "
                                             "itens do conjunto aumentam o efeito dela).",
}
# Itens com qualidade diferente de 20% no texto: o laboratório do Finder cola o item e roda `NormaliseQuality`, que
# sobe para 20% a qualidade abaixo de 20% de item sem `Unique ID:`, não corrompido e não espelhado. Com a linha
# `Unique ID:` (que o motor ignora) a qualidade do texto vale nos dois lados.
UNIQUE_ID = "Unique ID: calc-qualidade-do-texto"
TEXT_QUALITY = {"itens-branco-elmo-sem-qualidade": "branco-elmo-sem-qualidade", "itens-branco-peito-q12": "branco-peito-q12"}


def case(name: str, cls: str, level: int, items: list[tuple[str, str]], nota: str) -> dict:
    out = {"name": name, "nota": nota, "build": {"class": cls, "level": level, "items": [{"slot": s, "text": t} for s, t in items]},
           "fields": FIELDS}
    if name in OPEN:
        out["nota"] += " " + OPEN[name]
    if name in TEXT_QUALITY:
        # `Unique ID:` faz o `NormaliseQuality` do PoB deixar a qualidade do texto (é o que um item importado do jogo traz).
        for item in out["build"]["items"]:
            item["text"] = item["text"].rstrip("\n") + "\n" + UNIQUE_ID + "\n"
        out["nota"] += (" O texto leva `Unique ID:` para o laboratório do Finder não subir a qualidade para 20% ao colar "
                        "(ItemClass:NormaliseQuality, Classes/Item.lua): assim o PoB e o motor usam a qualidade do texto.")
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    W, R, U, S = test_items.WHITES, test_items.RARES, test_items.RUNES, test_items.squire_items()
    files: dict[str, list[dict]] = {}

    cls_of = {"branco-arco": "Ranger", "branco-besta": "Mercenary", "branco-bordao": "Monk", "branco-lanca": "Huntress",
              "branco-cetro": "Witch", "branco-varinha": "Sorceress", "branco-foco": "Sorceress", "branco-elmo-es": "Sorceress",
              "branco-peito-es": "Witch", "branco-peito-evasao": "Ranger", "branco-broquel": "Ranger", "branco-botas-eva-es": "Monk"}
    whites = [case(f"itens-{n}", cls_of.get(n, "Warrior"), 60, [W[n]], "um item branco, qualidade 20%; sem árvore nem skills") for n in W]
    whites.append(case("itens-conjunto-branco-warrior-l60", "Warrior", 60,
                       [W[n] for n in ("branco-maca-1m", "branco-escudo-torre", "branco-elmo-armadura", "branco-peito-arm-eva",
                                       "branco-luvas-arm-es", "branco-botas-eva-es", "branco-amuleto", "branco-anel", "branco-cinto")],
                       "nove peças brancas (maça de uma mão, escudo torre, elmo, peito, luvas, botas, amuleto, anel, cinto)"))
    whites.append(case("itens-duas-macas-brancas-warrior-l60", "Warrior", 60,
                       [W["branco-maca-1m"], ("Weapon 2", W["branco-maca-1m"][1])], "duas maças brancas (dual wield)"))
    files["30-itens-brancos.json"] = whites

    rcls = {"raro-arco": "Ranger", "raro-besta": "Mercenary", "raro-peito-eva-es": "Monk", "raro-luvas-evasao": "Ranger",
            "raro-amuleto": "Sorceress"}
    rares = [case(f"itens-{n}", rcls.get(n, "Warrior"), 70, [R[n]], "um item raro ou mágico com mods locais e globais; sem árvore nem skills")
             for n in R]
    rares.append(case("itens-conjunto-raro-warrior-l75", "Warrior", 75,
                      [R[n] for n in ("raro-maca-local", "raro-escudo", "raro-elmo-arm-es", "raro-peito-eva-es", "raro-luvas-evasao",
                                      "raro-botas", "raro-amuleto", "raro-anel-pob", "raro-anel2-pob", "raro-cinto")],
                      "dez peças raras: maça, escudo, elmo, peito, luvas, botas, amuleto, dois anéis (formato do PoB) e cinto"))
    files["30-itens-raros.json"] = rares

    runes = [case(f"itens-{n}", "Warrior", 70, [U[n]],
                  "runas: com `Rune:` (formato do PoB) as linhas saem dos dados da runa; no texto do jogo as runas são descobertas "
                  "pelas linhas (rune). Bonded não vale sem CanUseBonded") for n in U]
    runes.append(case("itens-conjunto-runas-warrior-l70", "Warrior", 70, [U[n] for n in U], "as cinco peças com runas juntas"))
    files["30-itens-runas.json"] = runes

    uniques = []
    squire = {n: v for n, v in S.items() if n.startswith("squire-")}
    knight = {n: v for n, v in S.items() if n.startswith("knight-")}
    for n, (slot, text) in squire.items():
        slot = {"Weapon 1": "Weapon 1", "Weapon 2": "Weapon 2"}.get(slot, slot)
        uniques.append(case(f"itens-{n}-q20", "Warrior", 80, [(slot, q20(text))],
                            "unique do Summon Squire (texto do jogo, oracle/builds/squire-companion.json) com a qualidade trocada por 20%"))
        if q20(text) != text:
            uniques.append(case(f"itens-{n}-como-copiado", "Warrior", 80, [(slot, text)],
                                "unique do Summon Squire como o jogo copia. O laboratório do Finder sobe a qualidade para 20% ao colar "
                                "(NormaliseQuality do PoB); o motor usa a qualidade do texto"))
    uniques.append(case("itens-conjunto-squire-no-jogador-q20", "Warrior", 80, [(s, q20(t)) for s, t in squire.values()],
                        "os seis uniques do Squire vestidos no jogador (duas Brutus' Lead Sprinkler), qualidade 20%"))
    for n, (slot, text) in knight.items():
        uniques.append(case(f"itens-{n}", "Warrior", 90, [(slot, text)],
                            "item do jogador de oracle/builds/squire.xml (formato do PoB, com Unique ID: a qualidade do texto vale)"))
    uniques.append(case("itens-conjunto-knight-xml-warrior-l90", "Warrior", 90, list(knight.values()),
                        "todos os itens do jogador de oracle/builds/squire.xml, sem árvore nem skills"))
    files["30-itens-uniques.json"] = uniques

    for name, cases in files.items():
        path = CALC / "oracle" / "cases" / name
        old = {c["name"]: c for c in json.loads(path.read_text(encoding="utf-8"))} if path.exists() else {}
        for c in cases:
            prev = old.get(c["name"], {})
            for keep in ("nota_extra", "tol", "abs"):
                if keep in prev:
                    c[keep] = prev[keep]
        missing = [n for n in old if n not in {c["name"] for c in cases}]
        cases.extend(old[n] for n in missing)  # nunca apaga um caso
        path.write_text("[\n" + ",\n".join(" " + json.dumps(c, ensure_ascii=False) for c in cases) + "\n]\n", encoding="utf-8")
        print(f"{path.relative_to(CALC)}: {len(cases)} casos")


if __name__ == "__main__":
    main()
