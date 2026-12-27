"""Gera renderer/data/route.js e renderer/data/rewards.js dos JSON de rota em tools/rota/ (um arquivo por bloco de atos).

Os JSON são a fonte editável da rota (passos, notas, quests, recompensas, fontes com data e pendências). Cada passo:
  area (id do Client.txt), kind (zone|boss|town|quest|trial), req (req|cheap|opt|asc), sp, quest, recompensa, title,
  notes, skipWhy, boss, lvl, dir. Validação: todo id tem de existir em renderer/data/areas.js.

Uso (na raiz do overlay):  python -I tools/rota.py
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
ROUTE = os.path.join(ROOT, "renderer", "data", "route.js")
REWARDS = os.path.join(ROOT, "renderer", "data", "rewards.js")
AREAS_JS = os.path.join(ROOT, "renderer", "data", "areas.js")

START_AREA = "G1_1"
END_ACT = 7
# chegada em cada ato (splits do timer): a primeira área em que o jogador entra no ato
ACT_START = {"G1_1": 1, "G2_1": 2, "G3_1": 3, "G4_town": 4, "G5_1": 5, "G5_town": 5, "G6_town": 6, "G6_1": 6, "G_Endgame_Town": END_ACT}
SHORT = {1: "A1", 2: "A2", 3: "A3", 4: "A4", 5: "A5", 6: "A6"}


def load_areas() -> dict:
    s = io.open(AREAS_JS, encoding="utf8").read()
    return json.loads(re.search(r"window\.AREAS = (\{.*?\});\n", s, re.S).group(1))


def slug(text: str) -> str:
    t = text.lower().replace("'", "")
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def js(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(", ", ": "))


def main() -> int:
    areas = load_areas()
    files = sorted(glob.glob(os.path.join(HERE, "rota", "*.json")))
    acts, sources, tips, pend, unmapped, rewards = [], [], [], [], [], {}
    seen_src = set()
    for fn in files:
        d = json.load(io.open(fn, encoding="utf8"))
        for f in d.get("fontes", []):
            key = f.get("url")
            if key in seen_src:
                continue
            seen_src.add(key)
            sources.append({"t": f.get("titulo", key), "url": key, "d": f.get("data_publicacao_ou_atualizacao", "")})
        tips += d.get("dicas_gerais", [])
        pend += d.get("pendente_verificar", [])
        unmapped += d.get("unmapped", [])
        for a in d["atos"]:
            act = int(a["act"])
            prefix = "a%d" % act
            steps = []
            for i, p in enumerate(a["passos"], 1):
                aid = p["area"]
                if aid not in areas:
                    raise SystemExit("%s: id desconhecido %s (ato %d, passo %d)" % (fn, aid, act, i))
                st = {"id": "%s-%02d" % (prefix, i), "area": aid, "zone": areas[aid]["n"]}
                if p.get("lvl"):
                    st["lvl"] = int(p["lvl"])
                st["kind"] = p["kind"]
                st["req"] = p["req"]
                if p.get("sp"):
                    st["sp"] = True
                q = (p.get("quest") or "").strip()
                rec = (p.get("recompensa") or "").strip()
                if q:
                    qid = "%sq-%s" % (prefix, slug(q))
                    r = rewards.setdefault(qid, {"n": q, "act": act, "r": []})
                    if rec and rec.lower() != "none":
                        if rec not in r["r"]:
                            r["r"].append(rec)
                        st["quests"] = [qid]
                        st["reward"] = rec   # o que esta entrega dá (rewards.js guarda a união de todas as entregas da quest)
                elif rec and rec.lower() != "none":
                    # passo sem quest (baú, altar, raro de zona): a recompensa sumia; entra com o começo do título como nome
                    nome = re.split(r"[:(]", p["title"])[0].strip()[:48] or areas[aid]["n"]
                    qid = "%sx-%s" % (prefix, slug(nome))
                    r = rewards.setdefault(qid, {"n": nome, "act": act, "r": []})
                    if rec not in r["r"]:
                        r["r"].append(rec)
                    st["quests"] = [qid]
                    st["reward"] = rec
                st["title"] = p["title"]
                if p.get("boss"):
                    st["boss"] = p["boss"]
                st["notes"] = list(p.get("notes") or [])
                if p.get("skipWhy"):
                    st["skipWhy"] = p["skipWhy"]
                if p.get("dir") is not None:
                    st["dir"] = int(p["dir"])
                steps.append(st)
            acts.append({"act": act, "name": a["nome"], "short": SHORT.get(act, "A%d" % act), "town": a["town"],
                         "townName": a.get("townName", ""), "skipsResumo": a.get("skipsResumo", ""),
                         "aprenda": a.get("aprenda", []), "steps": steps})
    acts.sort(key=lambda a: a["act"])
    towns = sorted(k for k, v in areas.items() if v["town"])
    hdr = ("/* Rota de rush da campanha do PoE 2. GERADO por tools/rota.py em %s de tools/rota/*.json: edite os JSON.\n"
           " * req: req (obrigatório) | cheap (opcional quase no caminho; aparece no Rush) | opt (opcional que custa tempo; só nos modos\n"
           " * Pontos/Completo) | asc (trial de ascendência; opção em ⚙). sp = dá ponto de passiva. quests = ids de rewards.js.\n"
           " * dir: graus no mapa (0 cima, 90 direita, 180 baixo, 270 esquerda), só onde a fonte dá direção fixa.\n"
           " * Afirmações marcadas [VERIFY] e a lista pendentes vêm dos guias e não foram conferidas em jogo. */\n") % date.today().isoformat()
    out = [hdr, "window.ROUTE = {\n", "  version: %s,\n" % js("1.0 · Atos 1 a 6"),
           "  startArea: %s,\n  endAct: %d,\n  actStart: %s,\n  towns: %s,\n" % (js(START_AREA), END_ACT, js(ACT_START), js(towns)),
           "  tips: [\n" + "".join("    %s,\n" % js(t) for t in tips) + "  ],\n",
           "  sources: [\n" + "".join("    %s,\n" % js(s) for s in sources) + "  ],\n",
           "  pendentes: [\n" + "".join("    %s,\n" % js(t) for t in pend) + "  ],\n",
           "  unmapped: " + js(unmapped) + ",\n",
           "  acts: [\n"]
    for a in acts:
        out.append("  /* ================================================================= %s */\n" % a["name"].upper())
        out.append("  { act: %d, name: %s, short: %s, town: %s, townName: %s,\n" % (a["act"], js(a["name"]), js(a["short"]), js(a["town"]), js(a["townName"])))
        out.append("    skipsResumo: %s,\n    aprenda: %s,\n    steps: [\n" % (js(a["skipsResumo"]), js(a["aprenda"])))
        for st in a["steps"]:
            out.append("      %s,\n" % js(st))
        out.append("  ]},\n")
    out.append("  ]\n};\n")
    # Guias antigos podem terminar antes do Ato 6. Conserve a última etapa disponível.
    out.append("""window.ROUTE.guideAct = (guide, act) =>
  (guide.variants || []).reduce((best, v) => v.act <= act && v.act > best ? v.act : best, 0) || act;
""")
    io.open(ROUTE, "w", encoding="utf8", newline="\n").write("".join(out))
    rh = ("/* Recompensas das quests do PoE 2 (iguais para todas as classes). GERADO por tools/rota.py em %s.\n"
          " * Chave: id usado em route.js (campo quests). n = nome da quest, act, r = lista do que dá (texto das fontes). */\n") % date.today().isoformat()
    body = "window.REWARDS = {\n" + "".join("  %s: %s,\n" % (js(k), js(v)) for k, v in rewards.items()) + "};\n"
    io.open(REWARDS, "w", encoding="utf8", newline="\n").write(rh + body)
    n = sum(len(a["steps"]) for a in acts)
    print("%s: %d atos, %d passos; %s: %d quests; %d fontes; %d pendências" % (ROUTE, len(acts), n, REWARDS, len(rewards), len(sources), len(pend)))
    for a in acts:
        c = {}
        for st in a["steps"]:
            c[st["req"]] = c.get(st["req"], 0) + 1
        print("  %s: %d passos %s, sp=%d" % (a["name"], len(a["steps"]), c, sum(1 for s in a["steps"] if s.get("sp"))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
