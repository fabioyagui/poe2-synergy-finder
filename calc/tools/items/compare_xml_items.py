"""Item por item de um XML do PoB: o que `Classes/Item.lua` monta (pob_oracle.lua) contra o que o motor monta
(`cargo run -p calc-items --example dump_items`). Mostra só o que difere: qualidade, armourData, weaponData e a soma
por (mod, tipo) dos modificadores numéricos. Ferramenta de investigação da parte Itens; não gera gabarito.

Uso: python calc/tools/items/compare_xml_items.py calc/oracle/builds/reais/knight-cetro-l85.xml
"""
from __future__ import annotations

import collections
import json
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
sys.path.insert(0, str(HERE))
import pob_oracle  # noqa: E402

KIND = {"BASE": "Base", "INC": "Inc", "MORE": "More", "FLAG": "Flag", "OVERRIDE": "Override"}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    root = ET.parse(sys.argv[1]).getroot()
    items = root.find("Items")
    slots = {}
    for s in items.iter("Slot"):
        if s.get("itemId") and s.get("itemId") != "0":
            slots.setdefault(int(s.get("itemId")), s.get("name"))
    asks = []
    for it in items.findall("Item"):
        iid = int(it.get("id"))
        slot = slots.get(iid)
        if not slot:
            continue
        num = int(m.group()) if (m := re.search(r"\d", slot)) and slot.startswith(("Weapon", "Ring")) else None
        asks.append({"id": iid, "slot": slot, "text": (it.text or "").strip(), "slotNum": num, "slot_num": num, "saved": True})
    pob = pob_oracle.ask(items=[{"text": a["text"], "slotNum": a["slotNum"] or 1} for a in asks])["items"]
    with tempfile.TemporaryDirectory() as tmp:
        req = Path(tmp) / "itens.json"
        req.write_text(json.dumps(asks), encoding="utf-8")
        exe = CALC / "target" / "release" / "examples" / "dump_items.exe"
        ours = json.loads(subprocess.run([str(exe), str(CALC / "gamedata" / "1.0"), str(req)], capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    for a, p, o in zip(asks, pob, ours):
        notes = []
        if "error" in p or "error" in o:
            print(f"== {a['slot']}: erro PoB={p.get('error')} motor={o.get('error')}")
            continue
        if (p.get("quality") or 0) != o["quality"]:
            notes.append(f"qualidade PoB {p.get('quality')} motor {o['quality']}")
        arm = p.get("armourData") or {}
        for k, mk in (("Armour", "armour"), ("Evasion", "evasion"), ("EnergyShield", "energy_shield"), ("Ward", "ward"), ("BlockChance", "block")):
            ov = (o.get("armour") or {}).get(mk) or 0
            if abs((arm.get(k) or 0) - ov) > 1e-6:
                notes.append(f"{k} PoB {arm.get(k)} motor {ov}")
        psum, osum = collections.Counter(), collections.Counter()
        for m in p["mods"]:
            if isinstance(m.get("value"), (int, float)) and not m["name"].startswith("Multiplier:QualityOn"):
                psum[(m["name"], KIND.get(m["type"], m["type"]))] += m["value"]
        for m in o["mods"]:
            osum[(m["stat"], m["kind"])] += m["value"]
        for key in sorted(set(psum) | set(osum)):
            if abs(psum.get(key, 0) - osum.get(key, 0)) > 1e-6:
                notes.append(f"{key[0]} {key[1]}: PoB {psum.get(key)} motor {osum.get(key)}")
        if notes or o["unmodelled"]:
            print(f"== {a['slot']} ({o['name']}, {o['base']})")
            for n in notes:
                print("   ", n)
            for u in o["unmodelled"]:
                print("    sem modelo:", u)


if __name__ == "__main__":
    main()
