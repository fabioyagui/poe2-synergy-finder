"""Camada de notas de patch: extração por regra do markdown das notas e aplicação sobre os registros do mapa."""
import json

from src import patch_layer as pl

NOTAS = """# Content Update 1.0.0
Fonte: https://pathofexile2.com/community/post/683

## Ascendancy Changes
### Titan
- The Earthbreaker Ascendancy Passive Skill now grants 35% Surpassing chance for Slam Skills (previously 25%).
### Infernalist
- The Seething Body and Grinning Immolation Ascendancy Passive Skills have been removed.
### Invoker
- The Elemental Expression Skill granted by ...and Scatter Them to the Winds Ascendancy Passive Skill is now an attack.

## Passive Skill Tree Changes
- Added a new Keystone Passive Skill near the Witch: Withering Disintegration. This grants Withered you inflict also increased Chaos Hit Damage Taken, and You deal no Damage over Time.
- The Pain Attunement Keystone Passive Skill has been reworked. It now grants: "Deal 20% more Damage for 8 seconds when you are Hit", and "Hits against you have 50% more Critical Damage Bonus".

## Skill Changes
- New Skill: Cyclone.
- Contagion: Now has Inflicts 1-47 Decay per second at Gem levels 1 to 20.
- Refutation: Can no longer be obtained.
- The Attack Speed Penalty has been removed from many Mace Skills.

## Support Gem Changes
- New Lineage Support: Zarokh's Refrain.
- Spell Totem Support: Now grants 20% more damage per Power Charge consumed (previously 10%).
- Upwelling I and II: Can no longer be obtained.
- Culmination I and II: Now have 30% more Damage.

## Unique Items
- New Unique item: Maligaro's Perfection.
- Reworked Unique item: Alpha's Howl.
  - Now grants the Werewolf Pack Skill.
  - It also now has +60 to Spirit.

## Player Changes
- Poison now has a base duration of 4 seconds (previously 2).
- You can now do things.

## Bug Fixes
- Fixed a bug where Contagion: Did nothing.
"""


def test_extrair_separa_alterados_novos_e_removidos():
    out = pl.extrair(NOTAS, "1.0.0", "u")
    por = {(r["kind"], r["name"]): r for r in out["registros"]}
    assert por[("ASCENDANCY_NODE", "Earthbreaker")]["ascendancy"] == "Titan"
    assert por[("ASCENDANCY_NODE", "Earthbreaker")]["lines"] == ["35% Surpassing chance for Slam Skills."]
    assert "Elemental Expression Skill is now an attack." in por[("ASCENDANCY_NODE", "...and Scatter Them to the Winds")]["lines"]
    assert por[("KEYSTONE", "Withering Disintegration")]["camada"]["muda"] == "novo"
    assert len(por[("KEYSTONE", "Pain Attunement")]["lines"]) == 2
    assert por[("SKILL", "Contagion")]["lines"][0].startswith("Inflicts 1-47 Decay")
    assert por[("SUPPORT", "Spell Totem")]["lines"] == ["20% more damage per Power Charge consumed."]
    assert ("SUPPORT", "Culmination I") in por and ("SUPPORT", "Culmination II") in por
    assert por[("UNIQUE", "Alpha's Howl")]["lines"] == ["The Werewolf Pack Skill.", "It also now has +60 to Spirit."]
    assert por[("RULE", "Poison")]["lines"][0].startswith("Poison now has a base duration")
    assert ("RULE", "You") not in por
    assert not any(r["camada"]["secao"].startswith("Bug Fixes") for r in out["registros"])
    assert {(x["kind"], x["name"]) for x in out["sem_texto"]} == {("SKILL", "Cyclone"), ("SUPPORT", "Zarokh's Refrain"), ("UNIQUE", "Maligaro's Perfection")}
    assert {x["name"] for x in out["removidos"]} == {"Seething Body", "Grinning Immolation", "Refutation", "Upwelling I", "Upwelling II"}
    assert all(r["estado"] == "hipotese" and r["id"].startswith("patch:1.0.0:") for r in out["registros"])


def test_aplicar_altera_acrescenta_e_remove(tmp_path, monkeypatch):
    monkeypatch.setattr(pl, "CAMADA", tmp_path)
    monkeypatch.setattr(pl, "NOTAS", tmp_path)
    (tmp_path / "c1-notas.md").write_text(NOTAS, encoding="utf-8")
    (tmp_path / "1.0.0-manual.json").write_text(json.dumps({
        "recursos": {"decay": ["ailment", "decay"]},
        "registros": [{"kind": "ASCENDANCY_NODE", "name": "Honourbound", "ascendancy": "Knight", "lines": ["Gain 4 Valour per 10 Glory consumed"]}],
    }), encoding="utf-8")
    dest = pl.construir("c1", "1.0.0")
    assert dest.name == "1.0.0.json" and pl.recursos_extras() == {"decay": ["ailment", "decay"]}
    records = [
        {"id": "s1", "kind": "SKILL", "name": "Contagion", "owner": "", "ascendancy": "", "tags": [], "lines": ["old"], "originals": ["old"]},
        {"id": "s2", "kind": "SKILL", "name": "Refutation", "owner": "", "ascendancy": "", "tags": [], "lines": ["x"], "originals": ["x"]},
        {"id": "u1", "kind": "SUPPORT", "name": "Upwelling II", "owner": "", "ascendancy": "", "tags": [], "lines": ["x"], "originals": ["x"]},
        {"id": "k1", "kind": "KEYSTONE", "name": "Pain Attunement", "owner": "", "ascendancy": "", "tags": [], "lines": ["x"], "originals": ["x"]},
    ]
    out, info = pl.aplicar(records)
    by = {r["name"]: r for r in out}
    assert "Refutation" not in by and "Upwelling II" not in by
    assert by["Contagion"]["lines"] == ["old", "Inflicts 1-47 Decay per second at Gem levels 1 to 20."]
    assert by["Contagion"]["camada"]["linhas_novas"] == by["Contagion"]["lines"][1:]
    assert by["Pain Attunement"]["camada"]["muda"] == "alterado"
    assert by["Withering Disintegration"]["id"] == "patch:1.0.0:withering-disintegration"
    assert by["Honourbound"]["source"].endswith("(manual)") and by["Honourbound"]["camada"]["muda"] == "novo"
    assert by["Spell Totem"]["camada"]["sem_correspondencia"] is True
    assert info["versoes"] == ["1.0.0"] and info["alterados"] == 2 and set(info["removidos"]) == {"Refutation", "Upwelling II"}
    # desativada: nada muda
    pl._set_ativa("1.0.0", False)
    assert pl.aplicar(records)[0] == records and pl.recursos_extras() == {}
