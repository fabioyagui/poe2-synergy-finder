"""Medida no PoB para a parte Ataque 3: campos por mão (`output.MainHand`/`output.OffHand`) e Full DPS.

O `oracle/parity.py` só lê campos de primeiro nível da saída do PoB; `MainHand.<campo>` e `OffHand.<campo>` são
tabelas dentro dela, e `includeInFullDPS` é um atributo do grupo no XML. Este módulo monta a build do caso como o
`parity.py` (mesma função), lê as duas tabelas e, quando o caso pede, marca os grupos no XML e lê `FullDPS`.
O resultado vai para `esperado` do caso (`make_ataque3_cases.py`).

Uso avulso: python calc/tools/offence/ataque3.py '<build.json do motor>' [filtro...]
"""
import json
import os
import re
import sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent


def lab_class():
    os.chdir(FINDER)
    for p in (str(FINDER), str(CALC / "oracle")):
        if p not in sys.path:
            sys.path.insert(0, p)
    from src.lab import Lab
    return Lab


def with_full_dps(xml: str, groups: dict) -> str:
    """Marca `includeInFullDPS` (e `groupCount`, quando a contagem não é 1) nos grupos pedidos ({índice base 1: n})."""
    seen = [0]

    def fix(m):
        seen[0] += 1
        attrs = re.sub(r'\s(includeInFullDPS|groupCount)="[^"]*"', "", m.group(1))
        if seen[0] in groups:
            attrs += ' includeInFullDPS="true"'
            if groups[seen[0]] != 1:
                attrs += f' groupCount="{groups[seen[0]]}"'
        return f"<Skill{attrs}>"

    return re.sub(r"<Skill\b([^>]*)>", fix, xml)


def hands(lab) -> dict:
    """`MainHand.<campo>` e `OffHand.<campo>` numéricos da skill selecionada (barra lateral do PoB)."""
    raw = lab.req("get_stats", {"fields": ["MainHand", "OffHand"], "scope": "main"})["stats"]
    out = {}
    for hand in ("MainHand", "OffHand"):
        table = raw.get(hand)
        if isinstance(table, dict):
            for k, v in table.items():
                if isinstance(v, (int, float)) and not isinstance(v, bool):
                    out[f"{hand}.{k}"] = v
    return out


def measure(lab, build: dict, fields=()) -> dict:
    """Monta `build` no PoB e devolve os campos por mão, `FullDPS`/`FullDotDPS` (com `build["full_dps"]`) e `fields`."""
    import parity
    case = {"name": "ataque3", "build": build, "fields": list(fields)}
    out = dict(parity.measure_pob(lab, case)["fields"])
    full = {int(e["group"]): int(e.get("count", 1)) for e in build.get("full_dps", [])}
    if full:
        # Os índices do caso são os do motor (ordem de `build.skills`); o PoB cria antes o grupo do ataque básico.
        from src.lab.engine import xml_groups
        xml = lab.export_xml()
        offset = sum(1 for g in xml_groups(xml) if g["ataque_basico"])
        lab.load_xml(with_full_dps(xml, {g + offset: n for g, n in full.items()}), "lab")
        got = lab.stats(["FullDPS", "FullDotDPS"] + list(fields))
        out.update(got)
    out.update(hands(lab))
    return out


if __name__ == "__main__":
    build = json.loads(sys.argv[1])
    filt = [f.lower() for f in sys.argv[2:]]
    with lab_class()() as lab:
        got = measure(lab, build, ["Speed", "TotalDPS", "AverageDamage", "CritChance", "HitChance", "CombinedDPS", "FullDPS"])
    for k in sorted(got):
        if not filt or any(f in k.lower() for f in filt):
            print(f"{k} = {got[k]}")
