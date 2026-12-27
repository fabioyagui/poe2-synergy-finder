"""Gera renderer/data/bonus.js: os bônus permanentes da campanha do PoE 2, por área, para o HUD e o painel.

Duas fontes, cruzadas com a rota (renderer/data/route.js) para cada bônus apontar o passo em que se ganha:
  pontos de passiva   os passos da rota com `sp: true` (12 passos x 2 pontos = 24, Kingsmarch incluído); o texto do
                      bônus é o campo `reward` do passo (o que a rota já diz ser ganho ali).
  outros bônus        o bloco `questRewards` de um guia do Mobalytics guardado em tools/cache/guias/<slug>.json
                      (resistência, Spirit, vida, slot de charm, armadura, mana, flasks, velocidade): texto do
                      modificador do jogo (`bakedDescription`), área e quest. As entradas de pontos do site ficam de
                      fora (a rota é a fonte dos pontos; o site não lista a Siege of Oriath de Kingsmarch).

Área do site -> id do Client.txt pelo nome em renderer/data/areas.js (AREA_FIX corrige os nomes que diferem). Um bônus
cuja área não está em nenhum passo da rota sai sem `step` (o HUD mostra ao entrar na área; o painel conta mesmo assim).

Uso (na raiz do overlay):  python -I tools/bonus.py
"""
import glob
import io
import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "renderer", "data", "bonus.js")
RAW = os.path.join(HERE, "cache", "guias")
AREAS_JS = os.path.join(ROOT, "renderer", "data", "areas.js")
ROUTE_JS = os.path.join(ROOT, "renderer", "data", "route.js")
REWARDS_JS = os.path.join(ROOT, "renderer", "data", "rewards.js")

# nome usado pelo site -> nome em areas.js (quando o prefixo "The " ou o nome inteiro diferem)
AREA_FIX = {
    "Clearfell": "Clearfell",
    "Deshar": "Deshar",
    "Keth": "Keth",
}
ACT_NUM = {"Act 1": 1, "Act 2": 2, "Act 3": 3, "Act 4": 4, "Act 5": 5, "Act 6": 6}
POINTS_RE = re.compile(r"Passive Skill Points?", re.I)


def js_object(path: str, var: str):
    """Lê `window.<var> = {...};` de um arquivo de dados do renderer: JSON numa linha só (areas.js) ou um por linha com
    vírgula final (rewards.js, escrito por rota.py)."""
    txt = io.open(path, encoding="utf8").read()
    m = re.search(r"window\.%s\s*=\s*" % re.escape(var), txt)
    if not m:
        raise SystemExit("%s: window.%s não encontrado" % (path, var))
    body = txt[m.end():]
    try:
        return json.JSONDecoder().raw_decode(body)[0]
    except ValueError:
        pass
    end = body.find("\n};")
    if end >= 0:
        body = body[: end + 2]
    body = re.sub(r",(\s*[}\]])", r"\1", body)   # vírgula final
    return json.loads(body)


def load_route_steps(path: str) -> list[dict]:
    """route.js não é JSON (chaves sem aspas): lê cada passo `{"id": ...}` por linha e o ato pelo bloco."""
    txt = io.open(path, encoding="utf8").read()
    steps, act = [], None
    for line in txt.splitlines():
        m = re.search(r'\{"act":\s*(\d+)', line) or re.search(r'^\s*\{\s*act:\s*(\d+)', line)
        if m:
            act = int(m.group(1))
        s = line.strip().rstrip(",")
        if s.startswith('{"id":'):
            try:
                st = json.loads(s)
            except ValueError:
                continue
            st["act"] = act
            steps.append(st)
    return steps


def kind_of(text: str) -> str:
    t = text.lower()
    if POINTS_RE.search(text):
        return "pontos"
    if "spirit" in t:
        return "spirit"
    if "resistance" in t:
        return "res"
    if "life" in t and "flask" not in t:
        return "vida"
    if "charm" in t:
        return "charm"
    return "outro"


def short(text: str) -> str:
    """Texto curto para o HUD: '+30 to Spirit' -> '+30 Spirit', '+10% to Cold Resistance' -> '+10% Cold Res'."""
    t = re.sub(r"\bto maximum\b", "", text)
    t = re.sub(r"\bto\b ", "", t)
    t = t.replace("Resistance", "Res").replace("increased", "+").replace("Grants Two", "+2").replace("Two ", "+2 ")
    t = t.replace("Weapon Set Passive Skill Points", "pontos de set").replace("Passive Skill Points", "pontos")
    t = t.replace("Global Armour, Evasion and Energy Shield", "Armour/Evasion/ES").replace("Maximum", "max")
    return re.sub(r"\s+", " ", t).strip()


def main() -> int:
    areas = js_object(AREAS_JS, "AREAS")
    by_name: dict[str, list[str]] = {}
    for aid, a in areas.items():
        by_name.setdefault(a["n"], []).append(aid)
    steps = load_route_steps(ROUTE_JS)
    if not steps:
        raise SystemExit("route.js: nenhum passo lido")
    rewards = js_object(REWARDS_JS, "REWARDS")

    def area_id(name: str) -> str | None:
        name = AREA_FIX.get(name, name)
        for cand in (name, "The " + name):
            if cand in by_name:
                return by_name[cand][0]
        for aid, a in areas.items():
            if a["n"].lower().startswith(name.lower()):
                return aid
        return None

    out, missing = [], []
    # 1) pontos de passiva: os passos sp da rota
    for st in steps:
        if not st.get("sp"):
            continue
        text = st.get("reward") or "+2 Passive Skill Points"
        m = re.search(r"\+(\d+) (Weapon Set )?Passive Skill Points?", text)
        n = int(m.group(1)) if m else 2
        out.append({
            "id": "pts-" + st["id"], "act": st["act"], "area": st["area"], "areaName": areas.get(st["area"], {}).get("n", st["area"]),
            "quest": st.get("boss") or next((rewards[q]["n"] for q in st.get("quests") or [] if q in rewards), None) or st.get("title", "").split(".")[0],
            "kind": "pontos", "n": n,
            "text": "+%d %sPassive Skill Points" % (n, m.group(2) or "") if m else text,
            "short": "+%d pontos%s" % (n, " de set" if m and m.group(2) else ""), "step": st["id"], "source": "rota",
        })
    # 2) os outros bônus: questRewards do guia do site mais recente no cache
    files = sorted(glob.glob(os.path.join(RAW, "*.json")), key=os.path.getmtime, reverse=True)
    quests, src = [], None
    for f in files:
        try:
            d = json.load(io.open(f, encoding="utf8"))
        except ValueError:
            continue
        q = (((d.get("data") or {}).get("questRewards")) or {}).get("quests")
        if q:
            quests, src = q, os.path.basename(f)
            break
    # O cache é opcional e pode ser anterior à 1.0.
    with io.open(os.path.join(HERE, "bonus-base.json"), encoding="utf8") as f:
        base = json.load(f)
    seen = set()
    for q in quests:
        quest, rew = q.get("quest") or {}, q.get("reward") or {}
        text = rew.get("bakedDescription") or " ".join(rew.get("modifiers") or [])
        if not text or POINTS_RE.search(text):
            continue
        aid = area_id(quest.get("area", ""))
        if not aid or areas[aid]["act"] > 4:
            missing.append(quest.get("area"))
            continue
        key = (aid, text)
        if key in seen:
            continue
        seen.add(key)
        act = ACT_NUM.get(quest.get("act"), areas[aid].get("act"))
        # o passo da rota nesta área: o que cita o chefe/quest, senão o primeiro passo não-cidade da área
        name = (rew.get("name") or quest.get("name") or "").lower()
        cands = [s for s in steps if s["area"] == aid]
        step = next((s for s in cands if name and (name in (s.get("boss") or "").lower() or name in (s.get("title") or "").lower() or name in (s.get("reward") or "").lower())), None)
        step = step or (cands[0] if cands else None)
        out.append({
            "id": rew.get("slug") or quest.get("slug"), "act": act, "area": aid, "areaName": areas[aid]["n"],
            "quest": rew.get("name") or quest.get("name"), "kind": kind_of(text), "text": text, "short": short(text),
            "step": step["id"] if step else None, "source": "mobalytics",
        })
    out.extend(b for b in base if not any(b["id"] == x["id"] or (b["area"], b["text"]) == (x["area"], x["text"]) for x in out))
    for st in steps:
        if st["act"] < 5 or st.get("sp") or not st.get("reward"):
            continue
        text = st["reward"]
        kind = kind_of(text)
        if kind in ("vida", "spirit"):
            out.append(dict(id=kind + "-" + st["id"], act=st["act"], area=st["area"], areaName=st["zone"],
                            quest=st.get("quest") or st["title"], kind=kind, text=text,
                            short=text.replace(" increased Maximum Life", " vida máxima").replace(" to Spirit", " Spirit"),
                            step=st["id"], source="rota"))
    out.sort(key=lambda b: (b["act"], steps.index(next(s for s in steps if s["id"] == b["step"])) if b["step"] else 9999))
    head = ("/* Bônus permanentes da campanha do PoE 2, por área. GERADO por tools/bonus.py em %s.\n"
            " * Pontos de passiva: passos `sp` de route.js (fonte: rota). Outros: rota, bonus-base.json e cache %s (Mobalytics; texto do\n"
            " * modificador do jogo). kind: pontos | spirit | res | vida | charm | outro; step = passo da rota em que se ganha\n"
            " * (null = área fora da rota); short = texto curto do HUD. Não edite à mão: rode o script de novo. */\n"
            % (date.today().isoformat(), src or "(nenhum)"))
    body = "window.BONUS = [\n" + "".join("  %s,\n" % json.dumps(b, ensure_ascii=False) for b in out) + "];\n"
    io.open(OUT, "w", encoding="utf8", newline="\n").write(head + body)
    pts = sum(b.get("n", 0) for b in out if b["kind"] == "pontos")
    print("%s: %d bônus (%d pontos de passiva em %d passos, %d outros); sem passo na rota: %d%s" % (
        OUT, len(out), pts, sum(1 for b in out if b["kind"] == "pontos"), sum(1 for b in out if b["kind"] != "pontos"),
        sum(1 for b in out if not b["step"]), ("; áreas não achadas: " + ", ".join(sorted(set(missing)))) if missing else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
