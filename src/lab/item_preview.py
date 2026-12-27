"""Comparar um item copiado do jogo com o equipado, no PoB 2 headless (pedido do autor, 2026-12-05).

Entrada: o texto que o jogo põe na área de transferência com Ctrl+C sobre um item ("Item Class: ...", "Rarity: ...",
mods um por linha) e o Snapshot do personagem (o XML que a ficha grava na pasta Builds do PoB 2). O item entra no slot
que a classe dele pede (anel: nos slots disponíveis, um de cada vez) e o PoB mede antes e depois: as mesmas medidas do juiz
(`diagnose.FIELDS`) e as linhas do Consertar que mudam de estado. Não há nota: cada medida diz se subiu ou desceu.

O PoB conta o item mesmo quando o personagem não tem os atributos; `avisos` diz quando o requisito não fecha.
Frascos, charms e joias não entram (frasco e charm o PoB não mede; joia depende do encaixe da árvore).
"""
from __future__ import annotations

import re

from . import diagnose, judge, pob_api, stages

# Classe de item do Ctrl+C do PoE 2 -> slot do PoB. Anel usa os slots disponíveis; o resto é fixo.
CLASS_SLOT = {
    "Wands": "Weapon 1", "Staves": "Weapon 1", "Quarterstaves": "Weapon 1", "Bows": "Weapon 1", "Crossbows": "Weapon 1",
    "One Hand Maces": "Weapon 1", "Two Hand Maces": "Weapon 1", "Spears": "Weapon 1", "Flails": "Weapon 1", "Sceptres": "Weapon 1",
    "Daggers": "Weapon 1", "Claws": "Weapon 1", "One Hand Swords": "Weapon 1", "Two Hand Swords": "Weapon 1",
    "One Hand Axes": "Weapon 1", "Two Hand Axes": "Weapon 1", "Talismans": "Weapon 1",
    "Shields": "Weapon 2", "Bucklers": "Weapon 2", "Foci": "Weapon 2", "Quivers": "Weapon 2",
    "Helmets": "Helmet", "Body Armours": "Body Armour", "Gloves": "Gloves", "Boots": "Boots",
    "Amulets": "Amulet", "Rings": "Ring", "Belts": "Belt",
}
UNSUPPORTED = {"Life Flasks": "frasco", "Mana Flasks": "frasco", "Charms": "charm", "Jewels": "joia", "Flasks": "frasco"}
# slot do PoB -> inventoryId da API da GGG (o painel acha o item atual na ficha por ele)
SLOT_GGG = {"Weapon 1": "Weapon", "Weapon 2": "Offhand", "Helmet": "Helm", "Body Armour": "BodyArmour", "Gloves": "Gloves", "Boots": "Boots",
            "Amulet": "Amulet", "Ring 1": "Ring", "Ring 2": "Ring2", "Ring 3": "Ring3", "Belt": "Belt"}
# o que o preview mostra, na ordem; todas sobem = melhor (o requisito de atributo vai em `avisos`)
SHOW = [("CombinedDPS", "DPS da skill principal"), ("Life", "Vida"), ("EnergyShield", "Escudo"), ("TotalEHP", "EHP"), ("Mana", "Mana"),
        ("FireResist", "Res. fogo"), ("ColdResist", "Res. gelo"), ("LightningResist", "Res. raio"), ("ChaosResist", "Res. caos"),
        ("Armour", "Armadura"), ("Evasion", "Evasão"), ("BlockChance", "Bloqueio"), ("EffectiveMovementSpeedMod", "Movimento"),
        ("Spirit", "Spirit"), ("Str", "Força"), ("Dex", "Destreza"), ("Int", "Inteligência"), ("ManaRegenRecovery", "Regen. de mana"),
        ("LifeRegenRecovery", "Regen. de vida")]
_HEAD = re.compile(r"^(Item Class|Rarity|Item Level|Level|Str|Dex|Int|Requirements):\s*(.*)$", re.I)


def parse_header(text: str) -> dict:
    """Classe, raridade, nome e base do texto copiado (as linhas antes do primeiro `--------`)."""
    lines = [l.strip() for l in str(text or "").replace("\r", "").split("\n")]
    if not any(l.lower().startswith("rarity:") for l in lines[:4]):
        raise ValueError("não parece um item copiado do jogo: Ctrl+C sobre o item no inventário e cole aqui")
    head = {}
    names = []
    for l in lines:
        if l.startswith("-----"):
            break
        m = _HEAD.match(l)
        if m:
            head[m.group(1).lower()] = m.group(2).strip()
        elif l:
            names.append(l)
    out = {"classe": head.get("item class", ""), "raridade": head.get("rarity", ""), "nome": names[0] if len(names) > 1 else None,
           "base": names[-1] if names else "", "ilvl": None}
    m = re.search(r"^Item Level:\s*(\d+)", str(text), re.M)
    if m:
        out["ilvl"] = int(m.group(1))
    return out


def slots_for(item_class: str, slot: str | None = None, filled: dict | None = None, *, third_ring: bool = False) -> list[str]:
    """`filled`: slot do PoB -> id do item equipado (0 = vazio). Anel: se há anel vazio, o item vai nele (sem trocar nada);
    com todos cheios, testa trocar cada um."""
    if slot:
        return [slot]
    if item_class in UNSUPPORTED:
        raise ValueError(f"{UNSUPPORTED[item_class]}: o PoB não mede este tipo de item no preview")
    s = CLASS_SLOT.get(item_class)
    if not s:
        raise ValueError(f"classe de item desconhecida: {item_class or '(sem Item Class)'}")
    if s != "Ring":
        return [s]
    filled = filled or {}
    rings = ["Ring 1", "Ring 2"]
    if third_ring or filled.get("Ring 3"):
        rings.append("Ring 3")
    empty = [r for r in rings if not filled.get(r)]
    return empty[:1] if empty else rings


def _delta(before: dict, after: dict) -> list[dict]:
    rows = []
    for k, label in SHOW:
        a, b = float(before.get(k) or 0), float(after.get(k) or 0)
        if a == 0 and b == 0:
            continue
        rows.append({"campo": k, "nome": label, "antes": round(a, 1), "depois": round(b, 1), "delta": round(b - a, 1)})
    return rows


def _judge_changes(before: dict, after: dict) -> list[dict]:
    rows_b = {(r["area"], r["nome"]): r for r in (before.get("consertar") or []) + (before.get("em_dia") or [])}
    rows_a = {(r["area"], r["nome"]): r for r in (after.get("consertar") or []) + (after.get("em_dia") or [])}
    out = []
    for key, ra in rows_a.items():
        rb = rows_b.get(key)
        if rb and (rb.get("estado") != ra.get("estado") or rb.get("atual") != ra.get("atual")):
            out.append({"area": ra["area"], "nome": ra["nome"], "alvo": ra.get("alvo"), "antes": rb.get("atual"), "depois": ra.get("atual"),
                        "estado_antes": rb.get("estado"), "estado_depois": ra.get("estado")})
    return out


def preview(text: str, snapshot_xml: str, slot: str | None = None, lab=None, plan_path: str | None = None) -> dict:
    """Mede o snapshot, equipa o item no PoB e mede de novo. Devolve antes/depois por slot testado."""
    header = parse_header(text)
    lab = lab or pob_api.judge_lab()
    snap = stages.active_only(snapshot_xml)
    build = judge.parse_build(snap)
    # Unfurled Finger libera o terceiro anel mesmo quando o XML omite o slot vazio.
    slots = slots_for(header["classe"], slot, build.get("slots"), third_ring=34785 in (build.get("nodes") or []))

    def measure(xml: str) -> dict:
        if plan_path:
            plan = pob_api.known_file(plan_path, "plano")
            return diagnose.diagnose(xml, plan.read_text(encoding="utf-8"), lab)
        return diagnose.judge_only(xml, lab)

    before = measure(snap)
    out_slots = []
    for s in slots:
        if s != slots[0]:
            measure(snap)   # recarrega o snapshot: o anel anterior sai
        lab.equip(s, text)
        after_xml = lab.export_xml()
        after = measure(after_xml)
        med_a, med_b = after.get("medidas") or {}, before.get("medidas") or {}
        avisos = []
        for att, req in (("Str", "ReqStr"), ("Dex", "ReqDex"), ("Int", "ReqInt")):
            if float(med_a.get(req) or 0) > float(med_a.get(att) or 0):
                avisos.append(f"exige {int(float(med_a[req]))} {att}, o personagem tem {int(float(med_a.get(att) or 0))}: o PoB conta o item mesmo assim")
        out_slots.append({"slot": s, "slot_ggg": SLOT_GGG.get(s, s), "medidas": _delta(med_b, med_a), "juiz": _judge_changes(before, after), "avisos": avisos,
                          "melhora": sum(1 for r in _delta(med_b, med_a) if r["delta"] > 0), "piora": sum(1 for r in _delta(med_b, med_a) if r["delta"] < 0)})
    return {"ok": True, "item": header, "slots": out_slots, "etapa": before.get("etapa"),
            "fonte": "PoB 2 headless: o item entra no slot e o build é medido de novo com a mesma config (faixa, inimigo padrão, sem cargas); "
                     "sem nota, cada medida diz se subiu ou desceu"}
