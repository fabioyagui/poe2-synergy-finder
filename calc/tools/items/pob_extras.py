"""O que o `oracle/parity.py` precisa pôr no PoB e que não é config do PoB: o conjunto de armas em uso e os frascos
e charms ligados. No PoB essas três coisas moram no XML da build (`weaponSet` do `<ItemSet>` e `active` do `<Slot>`,
Classes/ItemsTab.lua); o laboratório do Finder não tem ação para elas, então a build montada é exportada, o XML é
ajustado e carregado de novo.

Chaves de `build.config` do motor tratadas aqui (as mesmas que `calc-items` lê):
  useSecondWeaponSet: true      -> <ItemSet weaponSet="2">
  activeFlask1, activeFlask2    -> <Slot name="Flask N" active="true">
  activeCharm1 .. activeCharm6  -> <Slot name="Charm N" active="true">
"""
from __future__ import annotations

import re

KEY = re.compile(r"^(useSecondWeaponSet|active(Flask|Charm)\d)$")


def split(config: dict) -> tuple[dict, dict]:
    """(config do PoB, extras desta parte)."""
    extras = {k: v for k, v in config.items() if KEY.match(k)}
    return {k: v for k, v in config.items() if k not in extras}, extras


def patch_xml(xml: str, extras: dict) -> str:
    if extras.get("useSecondWeaponSet"):
        xml, n = re.subn(r'(<ItemSet\b[^>]*\bweaponSet=")1(")', r"\g<1>2\g<2>", xml)
        if not n:
            raise SystemExit("pob_extras: <ItemSet weaponSet=\"1\"> não encontrado no XML")
    for key, on in extras.items():
        m = re.match(r"^active(Flask|Charm)(\d)$", key)
        if not m or not on:
            continue
        slot = f"{m.group(1)} {m.group(2)}"
        xml, n = re.subn(rf'(<Slot\b(?![^>]*\bactive=)[^>]*\bname="{slot}")(\s*/>)', r'\g<1> active="true"\g<2>', xml)
        if not n:
            raise SystemExit(f"pob_extras: slot {slot} não encontrado no XML")
    return xml


def apply(lab, extras: dict) -> None:
    if any(extras.values()):
        lab.load_xml(patch_xml(lab.export_xml(), extras), "parity")
