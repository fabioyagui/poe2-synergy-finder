"""Ficha do personagem para o painel do overlay (2026-12-05): o inventário como o jogo mostra, as gems com os supports,
as medidas do PoB e o que está mais longe do alvo.

Entrada: o JSON do `Get Character` da API da GGG (`ggg_pob.fetch_character` ou um JSON guardado na biblioteca). Saída:
um dicionário pronto para desenhar, gravado em `data/cache/ficha/<nome>.json` para o painel abrir sem pedir à GGG de
novo (`load_cached`). Os ícones são URLs de `web.poecdn.com`; o painel os pede por `/api/pob/icon?u=` (`icon_bytes`,
cache em `data/cache/icons/`), porque a janela do Electron não carrega imagens de outra origem.

O que vem de onde: `equipamento` e `gems` saem do JSON da GGG (o que o jogo mostra, sem conta nenhuma); `medidas` e
`consertar` saem do PoB 2 headless (`diagnose.judge_only`, ou `diagnose.diagnose` quando há um plano por etapas).
`urgente` são as duas linhas do Consertar mais longe do alvo (estado longe ou médio): escolha de método, não regra do jogo.
"""
from __future__ import annotations

import hashlib
import json
import re
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

from src import storage

from . import diagnose, judge, pob_api, snapshot_import, stages

CACHE = storage.DATA / "cache" / "ficha"
ICONS = storage.DATA / "cache" / "icons"
ICON_HOSTS = ("https://web.poecdn.com/",)
# Ícones dos guias importados (overlay/tools/guia.py guarda as URLs em guides.js): gemas, suportes, bases e nós em webp,
# retrato da classe/ascendência em jpg. Só a pasta de imagens do PoE 2 do CDN do Mobalytics.
ICON_HOSTS_GUIDE = ("https://cdn.mobalytics.gg/assets/poe-2/",)
ICON_TYPES = {".png": ("image/png", (b"\x89PNG",)), ".webp": ("image/webp", (b"RIFF",)),
              ".jpg": ("image/jpeg", (b"\xff\xd8",)), ".jpeg": ("image/jpeg", (b"\xff\xd8",))}
ICON_MAX = 2_000_000
ICON_TIMEOUT = 15
# Slots do inventário do PoE 2 na ordem em que o painel os desenha; `Flask` x=0,1 são frascos e x>=2 charms.
GEAR_SLOTS = ("Weapon", "Offhand", "Weapon2", "Offhand2", "Weapon3", "Offhand3", "Helm", "BodyArmour", "Gloves", "Boots", "Amulet", "Ring", "Ring2", "Ring3", "Belt")
_TAG = re.compile(r"\[([^\]|]*)\|?([^\]]*)\]")


def plain(text) -> str:
    """Tira as marcas `[Attack|Attacks]` do texto da GGG: fica a forma mostrada (a segunda, se houver)."""
    return _TAG.sub(lambda m: m.group(2) or m.group(1), str(text or ""))


def _prop(props, name: str) -> str | None:
    for p in props or []:
        if str(p.get("name") or "") == name and p.get("values"):
            return str(p["values"][0][0])
    return None


def _mods(item: dict, key: str) -> list[str]:
    out = []
    for m in item.get(key) or []:
        out.append(plain(m.get("description") if isinstance(m, dict) else m))
    return [x for x in out if x]


def equipment_of(char: dict) -> list[dict]:
    """Itens equipados, um por slot, com tamanho em células e ícone; frascos e charms com a posição `x`."""
    rows = []
    for it in list(char.get("equipment") or []) + list(char.get("jewels") or []):
        slot = str(it.get("inventoryId") or "")
        kind = "charm" if slot == "Flask" and int(it.get("x") or 0) >= 2 else "flask" if slot == "Flask" else "jewel" if slot == "PassiveJewels" else "gear"
        # `socketedItems` mistura a runa (com `socket` = índice do encaixe) e a gem da skill que o item concede (`socket` nulo).
        runes = [{"nome": plain(s.get("typeLine")), "icon": s.get("icon"), "encaixe": s.get("socket"),
                  "efeito": [plain(m.get("description") if isinstance(m, dict) else m) for m in s.get("explicitMods") or []]}
                 for s in it.get("socketedItems") or [] if s.get("socket") is not None]
        granted = [{"nome": plain(g["values"][0][0]), "icon": g.get("icon")} for g in it.get("grantedSkills") or [] if g.get("values")]
        rows.append({
            "slot": slot, "tipo": kind, "x": int(it.get("x") or 0), "y": int(it.get("y") or 0), "w": int(it.get("w") or 1), "h": int(it.get("h") or 1),
            "nome": plain(it.get("name")) or None, "base": plain(it.get("typeLine") or it.get("baseType")), "raridade": str(it.get("rarity") or "Normal"),
            "ilvl": it.get("ilvl"), "icon": it.get("icon"), "corrompido": bool(it.get("corrupted")), "identificado": it.get("identified", True) is not False,
            "encaixes": len(it.get("sockets") or []), "runas": runes, "mods_runa": [plain(m) for m in it.get("runeMods") or []], "concede": granted,
            "implicitos": _mods(it, "implicitMods"), "explicitos": _mods(it, "explicitMods"), "encantos": _mods(it, "enchantMods"),
            "requisitos": [f"{plain(r.get('name'))} {r['values'][0][0]}" for r in it.get("requirements") or [] if r.get("values")],
        })
    return rows


def skills_of(char: dict) -> list[dict]:
    """Gems de skill com os supports encaixados (e quantos encaixes ainda estão vazios)."""
    out = []
    for s in char.get("skills") or []:
        if s.get("support"):
            continue
        sups = [{"nome": plain(x.get("typeLine")), "icon": x.get("icon"), "nivel": _prop(x.get("properties"), "Level")}
                for x in s.get("socketedItems") or []]
        total = len(s.get("gemSockets") or s.get("sockets") or [])
        out.append({"nome": plain(s.get("typeLine")), "nivel": _prop(s.get("properties"), "Level"), "custo": plain(_prop(s.get("properties"), "Cost")),
                    "icon": s.get("icon"), "skill_icon": s.get("gemSkill"), "encaixes": total, "vazios": max(0, total - len(sups)), "supports": sups,
                    "tags": plain(next((p.get("name") for p in s.get("properties") or [] if not p.get("values")), ""))})
    return out


DPS_FIELDS = ["CombinedDPS", "TotalDPS", "TotalDot", "AverageDamage", "Speed", "ManaCost"]
TYPES = ("Physical", "Lightning", "Cold", "Fire", "Chaos")
TYPE_PT = {"Physical": "físico", "Lightning": "raio", "Cold": "gelo", "Fire": "fogo", "Chaos": "caos"}
# Saída da aba Calcs (scope="calcs"): o que a tela de Skills do jogo mostra e os extras de cada skill.
EXTRA_FIELDS = ["CritChance", "CritMultiplier", "Time", "Duration", "AreaOfEffectRadiusMetres", "Cooldown", "StoredUses",
                "ProjectileCount", "Repeats", "DpsMultiplier", "SealMax", "SealCooldown", "GemLevel", "HitChance"] + \
               [t + s for t in TYPES for s in ("Min", "Max", "HitAverage", "CritAverage", "EffMult")]


def game_numbers(s: dict) -> dict | None:
    """Os números da tela de Skills do jogo a partir da saída do PoB: dano total (mín–máx) e hit médio **sem inimigo**
    (cada tipo de dano dividido pelo seu `EffMult`: resistência, armadura e o exposure que a própria skill aplica), hit
    médio com crítico, DPS = hit × lances por segundo, sem selos nem repetições (`DpsMultiplier`). Conferido em
    2026-12-05 no Entangle (jogo 35–50, 47,18 por hit, 52,37 DPS) e no Frost Bomb (jogo 79). None sem hit (DoT)."""
    num = lambda k: float(s.get(k) or 0)
    c = num("CritChance") / 100
    lo = hi = avg = 0.0
    for t in TYPES:
        eff = num(t + "EffMult") or 1.0
        lo += num(t + "Min") / eff
        hi += num(t + "Max") / eff
        avg += (num(t + "HitAverage") * (1 - c) + num(t + "CritAverage") * c) / eff
    if hi <= 0:
        return None
    return {"min": round(lo), "max": round(hi), "hit": round(avg, 1), "dps": round(avg * num("Speed"), 1)}


def extras_of(s: dict, weapon_set: int) -> list[list[str]]:
    """Os extras da tela de Skills do jogo (cast, crítico, cooldown, duração, área, selos, projéteis, custo) e o que só o
    PoB diz (nível efetivo da gem, o inimigo da faixa, o conjunto de armas), como pares [nome, valor]."""
    num = lambda k: float(s.get(k) or 0)
    rows = []
    if num("Time"):  # tempo de cast, ou o cooldown quando ele manda (Frost Bomb: 6 s)
        rows.append(["Tempo por uso", f"{num('Time'):.2f} s"])
    if num("Speed"):
        rows.append(["Usos por segundo", f"{num('Speed'):.2f}"])
    if num("CritChance"):
        rows.append(["Crítico", f"{num('CritChance'):g}% × {num('CritMultiplier'):g}"])
    if num("Cooldown"):
        rows.append(["Cooldown", f"{num('Cooldown'):.1f} s" + (f" · {int(num('StoredUses'))} usos" if num("StoredUses") > 1 else "")])
    if num("Duration"):
        rows.append(["Duração", f"{num('Duration'):.1f} s"])
    if num("AreaOfEffectRadiusMetres"):
        rows.append(["Área", f"raio {num('AreaOfEffectRadiusMetres'):g} m"])
    if num("ProjectileCount") > 1:
        rows.append(["Projéteis", f"{int(num('ProjectileCount'))}"])
    if num("SealMax"):
        rows.append(["Selos", f"máx {int(num('SealMax'))}, um a cada {num('SealCooldown'):g} s"])
    if num("Repeats") > 1:
        rows.append(["Repetições", f"{int(num('Repeats'))}"])
    if num("DpsMultiplier") and abs(num("DpsMultiplier") - 1) > 0.005:
        rows.append(["Multiplicador de DPS", f"×{num('DpsMultiplier'):.2f} (selos, repetições; o jogo não conta)"])
    if num("HitChance") and num("HitChance") < 100:
        rows.append(["Chance de acertar", f"{num('HitChance'):g}%"])
    if num("ManaCost"):
        rows.append(["Custo", f"{num('ManaCost'):g} Mana"])
    if num("GemLevel"):
        rows.append(["Nível efetivo da gem", f"{int(num('GemLevel'))} (com os +níveis de itens)"])
    top = max([num(t + "Max") for t in TYPES] + [0.0])
    enemy = [f"{TYPE_PT[t]} ×{num(t + 'EffMult'):.2f}" for t in TYPES if num(t + "Max") >= 0.05 * top and abs(num(t + "EffMult") - 1) > 0.005]
    if enemy:
        rows.append(["Inimigo da faixa", ", ".join(enemy) + " (armadura, resistência, exposure da própria skill)"])
    rows.append(["Conjunto de armas", "II" if weapon_set == 2 else "I"])
    return rows


def gem_dps(lab, xml: str) -> dict[str, dict]:
    """DPS de cada skill ativa do snapshot, pelo nome da gem, com a config da faixa (inimigo padrão, sem cargas); `0`
    pode ser skill que o PoB não modela. No PoE 2 cada skill usa o conjunto de armas a que está presa e o jogo troca
    sozinho; a API da GGG não diz qual é e o PoB calcula com um conjunto por vez. Com arma no segundo conjunto, cada
    skill é medida nos dois e fica a maior medida, com `set` = 1 ou 2 (o jogo mostra o número do conjunto da skill).
    `jogo` traz os números como a tela de Skills do jogo (`game_numbers`) e `extras` os detalhes (`extras_of`)."""
    out = {}
    xml = stages.active_only(xml)
    facts = judge.parse_build(xml)
    level = facts["level"]
    for ws in ((1, 2) if diagnose.has_swap(facts) else (1,)):
        diagnose.load_build(lab, xml, level, facts, weapon_set=ws)
        for i, g in enumerate(facts["groups"], 1):
            if not g["enabled"]:
                continue
            actives = [x["name"] for x in g["gems"] if x["enabled"] and not diagnose._is_support(x)]
            for j, name in enumerate(actives, 1):
                try:
                    lab.select(i, j)
                    s = lab.stats(DPS_FIELDS + EXTRA_FIELDS, scope="calcs")
                except Exception:
                    continue
                num = lambda k: float(s.get(k) or 0)
                row = {"dps": round(num("CombinedDPS") or num("TotalDPS")), "hit": round(num("AverageDamage")), "dot": round(num("TotalDot")),
                       "por_segundo": round(num("Speed"), 2), "custo": round(num("ManaCost")), "set": ws,
                       "jogo": game_numbers(s), "extras": extras_of(s, ws)}
                prev = out.get(name)
                if prev is None or (row["dps"], row["hit"]) > (prev["dps"], prev["hit"]):
                    out[name] = row
    return out


def _urgent(rows: list[dict], n: int = 2) -> list[dict]:
    return [r for r in sorted(rows, key=lambda r: -r.get("distancia", 0)) if r.get("estado") in ("longe", "médio")][:n]


def build(payload, lab=None, plan_path: str | None = None) -> dict:
    """Grava o snapshot no PoB 2, mede (juiz ou plano) e monta a ficha. Grava a ficha no cache e a devolve."""
    char = snapshot_import.character_of(payload)
    lab = lab or pob_api.judge_lab()
    saved = snapshot_import.save_snapshot(payload, lab)
    xml = Path(saved["path"]).read_text(encoding="utf-8")
    if plan_path:
        plan = pob_api.known_file(plan_path, "plano")
        diag = diagnose.diagnose(xml, plan.read_text(encoding="utf-8"), lab)
    else:
        diag = diagnose.judge_only(xml, lab)
    gems = skills_of(char)
    try:
        dps = gem_dps(lab, xml)
    except Exception:
        dps = {}
    for g in gems:
        g["pob"] = dps.get(g["nome"])
    out = {
        "ok": True, "quando": datetime.now().isoformat(timespec="seconds"), "epoch": int(time.time()),
        "personagem": {"nome": char.get("name"), "classe": diag.get("classe") or char.get("class"),
                       "ascendencia": None if str(diag.get("ascendencia") or "None") == "None" else diag.get("ascendencia"),
                       "classe_ggg": char.get("class"), "nivel": char.get("level"), "liga": char.get("league"), "realm": char.get("realm"),
                       "patch": (char.get("metadata") or {}).get("version")},
        "equipamento": equipment_of(char), "gems": gems, "skill_principal": diag.get("skill_principal"),
        "medidas": diag.get("medidas") or {}, "etapa": diag.get("etapa"), "consertar": diag.get("consertar") or [], "em_dia": diag.get("em_dia") or [],
        "arvore": diag.get("arvore") or {"alocados": [], "plano": []}, "set_armas": diag.get("set_armas") or 1,
        "urgente": _urgent(diag.get("consertar") or []), "snapshot": saved, "fonte": diag.get("fonte"),
            "fonte_ficha": "itens e gems: JSON da API da GGG (o que o jogo mostra); medidas, DPS por gem e alvos: PoB 2 headless "
                       "(config da faixa, inimigo padrão, sem cargas; 0 pode ser skill que o PoB não modela; com arma no segundo "
                       "conjunto, cada skill é medida nos dois conjuntos e fica a maior, marcada set II)",
    }
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / f"{snapshot_import.safe_name(char.get('name'))}.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    return out


def load_cached(name: str | None = None) -> dict | None:
    """A última ficha gravada (do personagem, ou a mais recente de todas)."""
    if not CACHE.is_dir():
        return None
    files = [CACHE / f"{snapshot_import.safe_name(name)}.json"] if name else sorted(CACHE.glob("*.json"), key=lambda p: -p.stat().st_mtime)
    for f in files:
        if f.is_file():
            try:
                out = json.loads(f.read_text(encoding="utf-8"))
                out["cache"] = True
                out["minutos"] = max(0, int((time.time() - int(out.get("epoch") or f.stat().st_mtime)) / 60))
                return out
            except (OSError, ValueError):
                continue
    return None


def icon_bytes(url: str) -> tuple[bytes, str]:
    """Ícone do cache ou baixado: PNG da CDN da GGG (`web.poecdn.com`) ou webp/jpg da pasta do PoE 2 do CDN do Mobalytics
    (ícones dos guias importados). ValueError para outra origem ou outro formato."""
    url = str(url or "")
    path = url.lower().split("?")[0]
    ext = "." + path.rsplit(".", 1)[-1] if "." in path.rsplit("/", 1)[-1] else ""
    ok_ggg = url.startswith(ICON_HOSTS) and ext == ".png"
    ok_guide = url.startswith(ICON_HOSTS_GUIDE) and ext in ICON_TYPES
    if not (ok_ggg or ok_guide):
        raise ValueError("ícone fora das CDNs aceitas (web.poecdn.com .png; cdn.mobalytics.gg/assets/poe-2 .webp/.jpg/.png)")
    ctype_ok, magics = ICON_TYPES[ext]
    ICONS.mkdir(parents=True, exist_ok=True)
    f = ICONS / (hashlib.sha1(url.encode()).hexdigest() + ext)
    if f.is_file():
        return f.read_bytes(), ctype_ok
    # User-Agent só ASCII: o CDN do Mobalytics responde 403 a um cabeçalho com acento (testado em 2026-12-05)
    req = urllib.request.Request(url, headers={"User-Agent": "PoE2 Synergy Finder (icones do painel)", "Accept": "image/*"})
    try:
        with urllib.request.urlopen(req, timeout=ICON_TIMEOUT) as r:
            ctype = str(r.headers.get("Content-Type") or "").split(";")[0].strip()
            data = r.read(ICON_MAX + 1)
    except (urllib.error.URLError, OSError) as e:
        raise ValueError(f"ícone não baixou: {e}") from e
    # o CDN do Mobalytics manda webp como application/octet-stream: os bytes iniciais decidem o formato
    if len(data) > ICON_MAX or not data.startswith(magics) or ctype not in (ctype_ok, "", "application/octet-stream"):
        raise ValueError(f"ícone inválido (não é {ctype_ok} ou passa de 2 MB)")
    f.write_bytes(data)
    return data, ctype_ok
