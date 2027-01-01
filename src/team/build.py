"""Leitura do conjunto ativo do XML do Hideout/PoB e comparação em um Lab descartável."""
from __future__ import annotations

import hashlib
import math
import re
import xml.etree.ElementTree as ET

from .roles import norm

SLOTS = {"Weapon 1": "weapon", "Weapon 2": "offhand", "Body Armour": "body",
         "Gloves": "gloves", "Boots": "boots", "Belt": "belt", "Helmet": "helmet",
         "Amulet": "amulet", "Ring": "ring", "Charm": "charms", "Flask": "flasks"}
FIELDS = ("Str", "Dex", "Int", "Life", "Mana", "ManaCost", "EnergyShield", "Armour", "Evasion",
          "FireResist", "ColdResist", "LightningResist", "ChaosResist", "SpiritUnreserved",
          "MissingFireResist", "MissingColdResist", "MissingLightningResist", "MissingChaosResist",
          "TotalEHP", "AverageDamage", "TotalDPS", "CombinedDPS", "TotalDot", "Speed")


def active(root, section, tag):
    parent = root.find(section)
    if parent is None:
        return None
    variants = parent.findall(tag)
    if not variants:
        return parent
    key = parent.get("active" + tag, "1")
    if tag == "Spec":
        return variants[int(key) - 1] if key.isdigit() and 1 <= int(key) <= len(variants) else None
    return next((v for v in variants if v.get("id") == key), None)


def parse(xml):
    if not isinstance(xml, str) or len(xml) > 1_800_000 or re.search(r"<!DOCTYPE|<!ENTITY", xml, re.I):
        raise ValueError("XML inválido ou muito grande.")
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as exc:
        raise ValueError("XML inválido.") from exc
    char = root.find("Build")
    if root.tag != "PathOfBuilding2" or char is None:
        raise ValueError("Exporte a build em XML pelo Hideout ou PoB 2.")
    skills = active(root, "Skills", "SkillSet")
    groups = [] if skills is None else skills.findall("Skill")
    index = int(char.get("mainSocketGroup") or 1)
    group = groups[index - 1] if 1 <= index <= len(groups) else None
    gems = [g for g in group.findall("Gem") if g.get("enabled") != "false"] if group is not None else []
    names = [g.get("nameSpec", "") for g in gems]
    tree = active(root, "Tree", "Spec")
    items = active(root, "Items", "ItemSet")
    kit = {}
    grants = []
    sets = {}
    uniques = []
    augments = []
    raw = {i.get("id"): (i.text or "").strip().splitlines() for i in root.findall("Items/Item")}
    for slot in ([] if items is None else items.findall("Slot")):
        lines = raw.get(slot.get("itemId"))
        if not lines or len(lines) < 2:
            continue
        name = slot.get("name", "")
        key = name.removesuffix(" Swap")
        role = SLOTS.get(key) or SLOTS.get(key.split(" ")[0])
        if role:
            # Apenas linhas de efeito. IDs, notas e dados do importador ficam no XML.
            start = next((i + 1 for i, line in enumerate(lines) if line.startswith("Implicits:")), len(lines))
            mods = [re.sub(r"\{[^}]*\}", "", line)[:180] for line in lines[start:start + 16]
                    if line and not line.startswith(("Unique ID:", "Note:", "Source:"))]
            kit.setdefault(role, []).append({"slot": name, "nome": lines[1][:120], "mods": mods})
        if lines[0].upper() == "RARITY: UNIQUE":
            uniques.append(lines[1][:120])
        for line in lines:
            if names and line.startswith("Grants Skill: ") and line.endswith(" " + names[0]):
                grants.append({"item": lines[1][:120], "slot": name, "linha": line[:200]})
        augments.extend(l[6:120] for l in lines if l.startswith("Rune: "))
    node_ids = tree.get("nodes", "").split(",") if tree is not None else []
    if tree is not None:
        for key in ("WeaponSet1", "WeaponSet2"):
            part = tree.find(key)
            if part is not None:
                sets[key] = [n for n in part.get("nodes", "").split(",") if n.isdigit()]
        for socket in tree.findall("Sockets/Socket"):
            lines = raw.get(socket.get("itemId"), [])
            if len(lines) >= 2:
                kit.setdefault("jewels", []).append({"slot": socket.get("nodeId"), "nome": lines[1][:120]})
    return {"id": hashlib.sha256(xml.encode()).hexdigest()[:16], "classe": char.get("className"),
            "ascendencia": char.get("ascendClassName"), "nivel": char.get("level"),
            "grupo": index, "parte": group.get("mainActiveSkill", "1") if group is not None else None,
            "skill": names[0] if names else "", "suportes": names[1:], "grupos": len(groups),
            "concedida_por": grants,
            "nos": len(set(filter(None, node_ids))), "arvore": tree.get("treeVersion") if tree is not None else None,
            "conjunto": items.get("weaponSet", "1") if items is not None else None, "passivas_por_conjunto": sets,
            "equipamento": kit, "unicos": uniques, "encaixes": augments}, root, gems


def tree_context(root, build):
    from src.lab import tree_view, usage
    tree = active(root, "Tree", "Spec")
    if tree is None:
        return {}
    ids = [int(i) for i in tree.get("nodes", "").split(",") if i.isdigit()]
    try:
        info = tree_view.view(ids, build["classe"], build["ascendencia"], usage._tree(build["arvore"]))
    except (OSError, KeyError, ValueError):
        return {}
    return {"tree": [n["nome"] for n in info["nos"] if n["tipo"] == "notable" and not n["asc"]],
            "ascendancy": [n["nome"] for n in info["nos"] if n["asc"] and n["tipo"] != "asc_start"],
            "keystones": [n["nome"] for n in info["nos"] if n["tipo"] == "keystone"]}


def context(build, role):
    if not build:
        return {}
    key = role.id
    if key == "weapon_set":
        return {"conjunto": build["conjunto"], "nos": build["passivas_por_conjunto"],
                "armas": {k: build["equipamento"].get(k, []) for k in ("weapon", "offhand")}}
    if key in build["equipamento"]:
        return {"itens": build["equipamento"][key]}
    fields = {"uniques": ["unicos"], "augments": ["encaixes"], "tree": ["nos", "arvore"],
              "ascendancy": ["classe", "ascendencia"], "supports": ["skill", "suportes"]}
    data = {k: build[k] for k in fields.get(key, ["skill", "grupo", "parte"])}
    if key in build.get("alocadas", {}):
        data["alocadas"] = build["alocadas"][key]
    return data


def measure(xml, remove="", factory=None):
    build, root, gems = parse(xml)
    if not gems:
        raise ValueError("Grupo principal vazio. Selecione uma skill antes de exportar.")
    variants = {"original": xml}
    if remove:
        candidates = [g for g in gems[1:] if norm(g.get("nameSpec", "")) == norm(remove)]
        if len(candidates) != 1:
            raise ValueError("Escolha um único suporte ativo do grupo principal.")
        candidates[0].set("enabled", "false")
        variants["sem_suporte"] = ET.tostring(root, encoding="unicode")
    if factory is None:
        from src.lab import Lab, hypothesis
        if hypothesis.active():
            raise ValueError("Desative a hipótese de patch no Lab antes de medir a build real.")
        factory = Lab
    out = {}
    with factory() as lab:
        for key, variant in variants.items():
            lab.load_xml(variant, "Synergy · equipe")
            stats = lab.stats(list(FIELDS))
            out[key] = {k: round(v, 3) for k, v in stats.items() if k in FIELDS
                        and type(v) in (int, float) and math.isfinite(v)}
            if not out[key]:
                raise RuntimeError("O PoB não devolveu métricas para este grupo.")
    if remove:
        out["retirado"] = remove
        out["delta"] = {k: round(v - out["original"][k], 3) for k, v in out["sem_suporte"].items()
                        if k in out["original"] and v != out["original"][k]}
    return out
