"""Caçada de interações num comando só.

  python calc/tools/caca/caca.py --build contexto.json [--campo TotalDPS] [--nome x]
  python calc/tools/caca/caca.py --xml "minha build.xml"

Passos: troca supports fracos da build por comuns melhores (para não culpar a build) -> mede cada peça e TODOS os pares na build montada -> liga estados (Low Life, Frozen...) para achar leitores sem
produtor -> ablação (o todo contra o melhor subconjunto) -> melhor substituto comum da mesma vaga -> trios -> guardas ->
outras builds -> PoB -> relatorio.md e resultado.json em private/busca/cacas/<nome>/.
O resultado é candidato, não resposta: nada aqui testa o jogo, e a contagem de quem joga é à parte.
"""
from __future__ import annotations
import argparse, itertools, json, os, re, subprocess, sys, tempfile, time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import guardas

RAIZ = Path(__file__).resolve().parents[3]
CALC = RAIZ / "calc"
DADOS, INDICE, BIN = CALC / "gamedata/1.0", CALC / "ui/data/index", CALC / "target/release"
REMOVIDOS = Path(__file__).with_name("removidos-1.0.json")
SINERGIA, SOBRE_SUB = 1.05, 1.03   # escolhas do método, não dados do jogo
# estado -> (config que o liga, texto de quem o produz). `None` = o contexto já liga
ESTADOS = {
    "inimigo em Low Life": ("conditionEnemyLowLife", r"enem\w+[^.\n]*count as being on low life"),
    "você em Low Life": ("conditionLowLife", r"(?:you |^)count as (?:being )?on low life|always on low life"),
    "inimigo Frozen": ("conditionEnemyFrozen", r"\bfreeze\b|\bfreezes\b|freeze buildup"),
    "inimigo Heavy Stunned": ("conditionEnemyHeavyStunned", r"heavy stun"),
    "inimigo Shocked": ("conditionEnemyShocked", r"chance to shock|\bshocks?\b"),
    "inimigo Chilled": ("conditionEnemyChilled", r"\bchills?\b"),
    "inimigo Ignited": ("conditionEnemyIgnited", r"chance to ignite|\bignites?\b"),
    "inimigo Bleeding": ("conditionEnemyBleeding", r"bleeding on hit|inflicts? bleeding|cause bleeding"),
    "inimigo Poisoned": ("conditionEnemyPoisoned", r"chance to poison|poison on hit"),
    "inimigo com armadura quebrada": ("conditionEnemyArmourBroken", r"break[^.\n]*armour|armour break"),
    "inimigo Cursed": ("conditionEnemyCursed", r"\bcurses?\b"),
    "vida cheia": ("conditionFullLife", r"count as (?:being )?on full life"),
    "crit recente": ("conditionCritRecently", r"critical hit chance"),
    "Power Charges": ("usePowerCharges", r"gain[^.\n]*power charge"),
    "Frenzy Charges": ("useFrenzyCharges", r"gain[^.\n]*frenzy charge"),
    "Endurance Charges": ("useEnduranceCharges", r"gain[^.\n]*endurance charge"),
}
A_PAGAR = ("atributo_faltando", "spirit_negativo")   # custo que gear ou árvore cobrem: mostra, não derruba
RESTRITIVA = re.compile(r"\bcannot\b|can't|\bno longer\b|\binstead\b|\bless\b", re.I)
# Texto que anula o de outra peça e que nem o motor nem o PoB leem.
CONTRADIZ = [(r"critical hit chance cannot be rerolled", r"inevitable[^\n]*critical|critical hit chance is lucky|rerolls?[^\n]*critical", "o crítico não pode ser rolado de novo")]
DANO = re.compile(r"damage|penetrat|critical|resist|low life|lucky|double|count as|additional time|extra", re.I)


def exe(n): return str(BIN / (n + (".exe" if os.name == "nt" else "")))
def ler(p): return json.loads(Path(p).read_text("utf8"))
def gravar(p, v): Path(p).write_text(json.dumps(v, ensure_ascii=False, indent=1), "utf8")
def fator(a, b): return a / b if a is not None and b else None
def curto(k): return k.split(":", 1)[1].rsplit("#", 1)[0]
def txt(n): return "?" if n is None else f"x{n:.2f}".replace(".", ",")


def rodar(build):
    """O motor inteiro numa build: {output, unmodelled, minions}."""
    r = subprocess.run([exe("calc-cli"), "--data", str(DADOS), "--build", "-"], input=json.dumps(build), capture_output=True, text=True, encoding="utf8")
    if r.returncode: raise RuntimeError(r.stderr.strip()[:300])
    return json.loads(r.stdout)


def buscar(build, campo, *extra, threads=6):
    """calc-search numa build (dict)."""
    with tempfile.TemporaryDirectory() as t:
        b, o = Path(t, "b.json"), Path(t, "o.json"); gravar(b, build)
        r = subprocess.run([exe("calc-search"), "--data", str(DADOS), "--index", str(INDICE), "--build", str(b), "--field", campo, "--exclude", str(REMOVIDOS),
                            "--threads", str(threads), "--out", str(o), *extra], capture_output=True, text=True, encoding="utf8", stdin=subprocess.DEVNULL)
        if r.returncode: raise RuntimeError(r.stderr.strip()[:300])
        return ler(o)


def medir(build, campo, conjuntos, threads=6):
    """conjuntos: listas de chaves, ou {"pecas", "build"}. Devolve (valor do contexto, [linhas])."""
    cs = [c if isinstance(c, dict) else {"pecas": list(c)} for c in conjuntos]
    if not cs: return None, []
    with tempfile.TemporaryDirectory() as t:
        p = Path(t, "s.json"); gravar(p, cs)
        d = buscar(build, campo, "--sets", str(p), threads=threads)
    return d["contexto"][0], [{**r, "v": (r.get("valores") or [None])[0], "b0": (r.get("base") or [None])[0]} for r in d["conjuntos"]]


def ablar(build, campo, grupos, threads=6):
    """Todos os subconjuntos de cada grupo. Devolve [{pecas, ganho, sub, sub_pecas, sobre_sub, sinergia, valores}] ou None."""
    subs = [[frozenset(c) for n in range(1, len(g) + 1) for c in itertools.combinations(g, n)] for g in grupos]
    f0, rs = medir(build, campo, [sorted(s) for ss in subs for s in ss], threads)
    it = iter(rs); out = []
    for g, ss in zip(grupos, subs):
        linhas = {s: next(it) for s in ss}; todo = linhas[frozenset(g)]
        if todo["v"] is None or not f0: out.append(None); continue
        v = {s: r["v"] for s, r in linhas.items() if r["v"] is not None}; v[frozenset()] = f0
        melhor = max((s for s in v if len(s) < len(g)), key=lambda s: v[s])
        # Sinergia: cada peça sozinha contra a sua própria base (as mesmas vagas de support abertas).
        prod = todo["b0"] or f0
        for p in g:
            r = linhas[frozenset([p])]
            prod *= (r["v"] / r["b0"]) if r["v"] and r["b0"] else 1
        out.append({"pecas": list(g), "ganho": todo["v"] / f0, "sub": v[melhor] / f0, "sub_pecas": sorted(melhor),
                    "sobre_sub": todo["v"] / v[melhor], "sinergia": fator(todo["v"], prod), "valores": {" + ".join(sorted(map(curto, s))) or "contexto": x for s, x in v.items()}})
    return out


def substitutos(build, campo, cands, soz, threads):
    """Troca cada support e cada nó do grupo pelo melhor comum da mesma vaga (support não lineage; nó de custo igual ou menor)."""
    sup = sorted((s for s in soz if s["tipo"] == "support" and not s["info"].get("lineage") and s["estado"] == "muda o campo" and not s["nao_modelado"]), key=lambda s: -(s["ganho"] or 0))[:40]
    nos = sorted((s for s in soz if s["tipo"] in ("notable", "keystone", "ascendancy") and s["estado"] == "muda o campo"), key=lambda s: -(s["ganho"] or 0))
    info = {s["chave"]: s for s in soz}; pedidos, dono = [], []
    for i, c in enumerate(cands):
        for p in c["pecas"]:
            x = info.get(p)
            if not x: continue
            if x["tipo"] == "support": troca = sup
            elif x["tipo"] == "ascendancy": troca = [n for n in nos if n["tipo"] == "ascendancy" and (n["info"]["pontos"] or 0) <= (x["info"]["pontos"] or 0)][:25]
            elif x["tipo"] in ("notable", "keystone"): troca = [n for n in nos if n["tipo"] != "ascendancy" and n["info"]["pontos"] <= x["info"]["pontos"]][:25]
            else: continue
            resto = [q for q in c["pecas"] if q != p]
            for t in troca:
                if t["chave"] not in c["pecas"]: pedidos.append(resto + [t["chave"]]); dono.append((i, p, t["chave"]))
    f0, rs = medir(build, campo, pedidos, threads)
    for (i, p, t), r in zip(dono, rs):
        if r["v"] is None: continue
        m = cands[i].setdefault("substituto", {})
        if p not in m or r["v"] / f0 > m[p]["ganho"]: m[p] = {"por": t, "ganho": r["v"] / f0}


def ajustar(build, campo, threads):
    """Enche o grupo principal com supports comuns que o motor lê por inteiro, um a um, enquanto renderem mais de 2%."""
    postos = []
    for _ in range(5):
        d = buscar(build, campo, "--kinds", "support", "--pairs", "none", threads=threads)
        bons = [s for s in d["sozinhas"] if s["estado"] == "muda o campo" and not s["nao_modelado"] and not s["info"].get("lineage") and (s["ganho"] or 0) > .02]
        if not bons: break
        _, r = medir(build, campo, [{"pecas": [bons[0]["chave"]], "build": True}], threads); build = r[0]["build"]; postos.append(bons[0]["nome"])
    return build, postos


def pontes(build, campo, est):
    """Leitor + peça cujo texto diz "count as ...": o motor pode não ler a peça, então quem mede é o PoB."""
    out = []
    for e in est:
        if e["config"] not in ("conditionEnemyLowLife", "conditionLowLife", "conditionFullLife"): continue
        prod = [k for k in e["produtores"] if not k.startswith("gem:")][:3]
        out += [{"pecas": sorted([x["peca"], k]), "estado": e["estado"]} for x in e["leitores"][:3] for k in prod if k != x["peca"]]
    return out


def texto_nao_lido(s):
    """Linhas de jogo que o motor não usa. "lido e não usado" é nome interno: vale o texto da própria peça."""
    if not s.get("nao_modelado"): return []
    puro = [x for x in s["nao_modelado"] if not x.startswith("lido e não usado") and re.search(r"\s", x)]
    return [x for x in puro or s["info"].get("texto") or [] if DANO.search(x)]


def nos_nao_lidos(soz, cands, nos=5, pecas=8):
    """Nós de ascendência que o motor não lê, em par com as peças que mais aparecem nas candidatas: quem mede é o PoB."""
    leitores = [s["chave"] for s in soz if s["tipo"] == "ascendancy" and (s["ganho"] or 0) < .02 and texto_nao_lido(s)][:nos]
    comuns = [k for k, _ in Counter(k for c in cands for k in c["pecas"]).most_common(pecas)]
    return [{"pecas": sorted([n, k]), "estado": f"{curto(n)} não é lido"} for n in leitores for k in comuns if k != n]


def estados(build, campo, soz, textos, threads):
    """Peças que rendem mais com um estado ligado à mão, e quem o produz segundo o texto."""
    normal = {s["chave"]: 1 + (s["ganho"] or 0) for s in soz if s["estado"] != "recusado pela skill"}
    def um(it):
        nome, (cfg, rx) = it
        if (build.get("config") or {}).get(cfg): return None
        b = {**build, "config": {**(build.get("config") or {}), cfg: True}}
        d = buscar(b, campo, "--pairs", "none", threads=2)
        le = [{"peca": s["chave"], "sem": round(normal[s["chave"]], 3), "com": round(1 + s["ganho"], 3)} for s in d["sozinhas"]
              if s["ganho"] is not None and s["chave"] in normal and 1 + s["ganho"] > 1.08 * max(normal[s["chave"]], .01)]
        le.sort(key=lambda x: -x["com"] / max(x["sem"], .01))
        return {"estado": nome, "config": cfg, "leitores": le[:12], "total_leitores": len(le), "produtores": [k for k, t in textos.items() if re.search(rx, t, re.I | re.M)][:25]}
    with ThreadPoolExecutor(3) as ex: return [x for x in ex.map(um, ESTADOS.items()) if x and x["leitores"]]


def textos_das(soz):
    """chave -> texto de jogo da peça."""
    gear = {u["n"]: u["x"] for u in ler(INDICE / "gear.json")["uniques"]}; d = guardas.dados(); out = {}
    for s in soz:
        if s["tipo"] == "unique": t = gear.get(s["nome"], "")
        elif s["tipo"] in ("notable", "keystone", "ascendancy"): t = "\n".join(s["info"].get("texto") or [])
        else: t = "\n".join(str(d["skills"].get(g["granted_effect_id"], {}).get("description") or "") for g in d["gems"].get(s["nome"], []))
        if s["estado"] != "recusado pela skill": out[s["chave"]] = t
    return out


def outras_builds(cands, campo, minhas, limite):
    """O mesmo grupo em outras builds reais: em quantas cabe e em quantas ainda é interação."""
    cli = exe("calc-cli"); xs = [p for p in sorted((CALC / "oracle/builds/reais").glob("*.xml")) if int((re.search(r"-l(\d+)", p.stem) or [0, 0])[1]) >= 60 and "grupo-no" not in p.stem]
    def uma(p):
        try:
            b = importar(p, cli)
            if (b["class"], b.get("ascendancy"), principal(b)) == minhas: return None
            return p.stem, ablar(b, campo, [c["pecas"] for c in cands], 2)
        except (RuntimeError, KeyError, StopIteration): return None
    with ThreadPoolExecutor(3) as ex: rs = [r for r in ex.map(uma, xs[:limite]) if r]
    for i, c in enumerate(cands):
        cabe = [(n, a[i]) for n, a in rs if a and a[i]]
        c["outras"] = {"cabe": len(cabe), "vale": sum(x["sinergia"] >= SINERGIA and x["sobre_sub"] >= SOBRE_SUB for _, x in cabe if x["sinergia"]),
                       "builds": [{"build": n, "ganho": round(x["ganho"], 3), "sobre_sub": round(x["sobre_sub"], 3), "sinergia": round(x["sinergia"] or 0, 3)} for n, x in cabe]}


def importar(xml, cli=None):
    r = subprocess.run([cli or exe("calc-cli"), "--data", str(DADOS), "--xml", str(xml)], capture_output=True, text=True, encoding="utf8", stdin=subprocess.DEVNULL)
    d = json.loads(r.stdout or "{}")
    if "import" not in d or "build" not in d["import"]: raise RuntimeError(f"{xml}: {d.get('error') or r.stderr[:200]}")
    b = d["import"]["build"]; b.setdefault("config", {}); return inimigo(b)


def inimigo(b):
    """Sem `enemyIsBoss` o motor e o PoB usam padrões diferentes; a caçada declara Boss."""
    b["config"] = {"enemyIsBoss": "Boss", **(b.get("config") or {})}; return b


def principal(b): return b["skills"][(b.get("main") or {}).get("group", 1) - 1]["gems"][0]["name"]


def no_pob(args):
    """Processo à parte: mede cada build no PoB. Grupos dados por item ou nó (`source`) o PoB cria sozinho."""
    builds, campo = args
    sys.path[:0] = [str(RAIZ), str(CALC / "oracle")]; os.chdir(RAIZ)
    import parity
    from src.lab import Lab
    out = []
    with Lab() as lab:
        for b in builds:
            b = json.loads(json.dumps(b)); alvo = b["skills"][(b.get("main") or {}).get("group", 1) - 1]
            if not alvo.get("source"):
                b["skills"] = [g for g in b["skills"] if not g.get("source")]
                b["main"] = {**(b.get("main") or {}), "group": b["skills"].index(alvo) + 1}
            try: out.append(parity.measure_pob(lab, {"name": "caca", "build": b, "fields": [campo]})["fields"].get(campo))
            except Exception as e: out.append(f"erro: {e}"[:200]); lab.restart_if_dead()
    return out


def caminho(build, pecas):
    """Nós do meio até cada nó das peças. O PoB descarta nó solto; o caminho entra também na base, para não contar como ganho."""
    arv = ler(INDICE / "tree.json"); asc = {n["i"]: n.get("a") for n in arv["nodes"]}; viz = {}
    for x, y, *_ in arv["links"]: viz.setdefault(x, []).append(y); viz.setdefault(y, []).append(x)
    tem = set(build["passives"]) | {arv["starts"].get(build["class"]), arv["asc_starts"].get(build.get("ascendancy"))} - {None}; meio = set()
    for alvo in sorted(int(k.rsplit("#", 1)[1]) for k in pecas if re.search(r"#\d+$", k)):
        if alvo in tem: continue
        de, fila = {alvo: None}, [alvo]
        for n in fila:
            if n in tem: break
            for v in sorted(viz.get(n, [])):
                if v not in de and (v in tem or asc.get(v) == asc.get(alvo)): de[v] = n; fila.append(v)
        else: continue
        n = de[n]
        while n is not None: tem.add(n); meio |= {n} - {alvo}; n = de[n]
    alvos = {int(k.rsplit("#", 1)[1]) for k in pecas if re.search(r"#\d+$", k)}
    return tuple(sorted(meio - set(build["passives"]) - alvos))


def conferir_pob(build, campo, cands):
    from concurrent.futures import ProcessPoolExecutor
    tarefas, dono = [build], [((), ())]; por_via = {}
    vias = [caminho(build, c["pecas"]) for c in cands]
    for c, via in zip(cands, vias): por_via.setdefault(via, {}).update({s: 1 for n in range(1, len(c["pecas"]) + 1) for s in itertools.combinations(c["pecas"], n)})
    for via, subs in por_via.items():
        base = {**build, "passives": [*build["passives"], *via]}
        if via: tarefas.append(base); dono.append((via, ()))
        _, rs = medir(base, campo, [{"pecas": list(s), "build": True} for s in subs])
        for s, r in zip(subs, rs):
            if r.get("build"): tarefas.append(r["build"]); dono.append((via, s))
    meio = (len(tarefas) + 1) // 2
    with ProcessPoolExecutor(2) as ex: a, b = ex.map(no_pob, [(tarefas[:meio], campo), (tarefas[meio:], campo)])
    medido = dict(zip(dono, a + b)); num = lambda v: isinstance(v, (int, float))
    for c, via in zip(cands, vias):
        f0 = medido[(via, ())]; todo = medido.get((via, tuple(c["pecas"])))
        if not num(f0) or not f0 or not num(todo): c["pob"] = {"erro": str(todo if num(f0) and f0 else f0)}; continue
        sub = max([f0] + [v for n in range(1, len(c["pecas"])) for s in itertools.combinations(c["pecas"], n) if num(v := medido.get((via, s)))])
        c["pob"] = {"ganho": todo / f0, "sobre_sub": todo / sub, "via": len(via)}
    f0 = medido[((), ())]
    return f0 if num(f0) and f0 else None


def veredito(c):
    m = [f"o texto proíbe: {x}" for x in c.get("contradicao", [])]
    if c["sobre_sub"] < SOBRE_SUB: m.append(f"o melhor subconjunto ({' + '.join(map(curto, c['sub_pecas'])) or 'nada'}) já dá {txt(c['sub'])}")
    for p, s in (c.get("substituto") or {}).items():
        if s["ganho"] >= c["ganho"]: m.append(f"{curto(s['por'])} no lugar de {curto(p)} dá {txt(s['ganho'])}")
    m += [f"{a['codigo']}: {a['msg']}" for a in c.get("avisos", []) if a["nivel"] == "barra" and a["codigo"] not in A_PAGAR]
    if (p := c.get("pob") or {}).get("ganho") and p["sobre_sub"] < SOBRE_SUB: m.append(f"no PoB o todo é só {txt(p['sobre_sub'])} do melhor subconjunto")
    if m: return "cai", m
    if c.get("ler_antes"): return "ler o texto antes", c["ler_antes"]
    if c.get("estado"): return ("fica de pé", []) if p.get("ganho") else ("sem PoB", [p.get("erro", "")])
    if (o := c.get("outras") or {}).get("cabe") and not o["vale"]: return "só nesta build", [f"cabe em {o['cabe']} outras builds e não se repete em nenhuma"]
    if not p.get("ganho"): return "sem PoB", [p.get("erro", "não foi conferida no PoB")]
    return "fica de pé", []


def ler_texto(c, textos, soz):
    """Preenche `restricoes`, `contradicao` e `ler_antes` (proibição escrita que o motor não aplica)."""
    ts = {k: textos.get(k, "") for k in c["pecas"]}
    c["restricoes"] = [f"{curto(k)}: {l}" for k, t in ts.items() for l in t.splitlines() if RESTRITIVA.search(l)][:5]
    c["contradicao"] = [f"{curto(a)} e {curto(b)}: {m}" for x, y, m in CONTRADIZ for a, s in ts.items() for b, t in ts.items() if a != b and re.search(x, s, re.I) and re.search(y, t, re.I)]
    c["ler_antes"] = [f"{curto(k)}: {l}" for k in c["pecas"] for l in (soz.get(k, {}).get("nao_modelado") or []) if re.search(r"\bcannot\b|can't", l, re.I)]


def rolado(b):
    """Uniques do índice vêm com a faixa; a guarda compara com o meio dela."""
    meio = lambda m: f"{(float(m[1]) + float(m[2])) / 2:g}"
    return {**b, "items": [{**i, "text": guardas.uniques.FAIXA.sub(meio, i["text"])} for i in b.get("items") or []]}


def cacar(build, campo, saida, nome, a):
    t0 = time.time(); diz = lambda m: print(f"[{time.time() - t0:4.0f} s] {m}", flush=True); postos = []
    if not a.sem_ajuste:
        build, postos = ajustar(build, campo, a.threads); diz(f"supports trocados na base: {', '.join(postos) or 'nenhum'}")
    ctx = rodar(build); skill = principal(build)
    diz(f"{skill}: medindo todas as peças e pares ({campo} = {ctx['output'].get(campo)})")
    cru = saida / "varredura.json"
    if a.reusar and cru.exists(): d = ler(cru)
    else: d = buscar(build, campo, "--pairs", "all", "--seconds", str(a.segundos), "--top", "150", threads=a.threads); gravar(cru, d)
    p, soz = d["pares"], d["sozinhas"]
    diz(f"{p['medidos']} de {p['total']} pares")
    pares = {}
    for l in ("duas_zeradas", "uma_zerada", "por_sinergia"):
        for x in p[l]:
            if (x["sinergia"] or 0) >= SINERGIA: pares.setdefault(tuple(sorted(x["chaves"])), x)
    grupos = [list(k) for k, _ in sorted(pares.items(), key=lambda kx: -(kx[1]["sinergia"]))][:a.finalistas]
    cands = [c for c in ablar(build, campo, grupos, a.threads) if c]
    textos = textos_das(soz); est = estados(build, campo, soz, textos, a.threads); diz("estados e ablação prontos")
    # Trios: sobre os pares de pé, a peça que rende no par mais do que rende sozinha.
    vivos = sorted((c for c in cands if c["sobre_sub"] >= SOBRE_SUB), key=lambda c: -c["sobre_sub"] * c["ganho"])[:12]
    g1 = {s["chave"]: 1 + (s["ganho"] or 0) for s in soz if s["estado"] != "recusado pela skill"}
    boas = [s["chave"] for s in soz if s["chave"] in g1][:250] + [k for x in est for y in x["leitores"] for k in [y["peca"]]]
    ped = [(c, q) for c in vivos for q in dict.fromkeys(boas) if q not in c["pecas"]]
    _, rs = medir(build, campo, [c["pecas"] + [q] for c, q in ped], a.threads); f0 = d["contexto"]["valor"][0]; trios = {}
    for (c, q), r in zip(ped, rs):
        if r["v"] and (s := r["v"] / f0 / c["ganho"] / max(g1[q], 1)) >= 1.08: trios[frozenset(c["pecas"] + [q])] = s * r["v"]
    trios = [sorted(k) for k in sorted(trios, key=trios.get, reverse=True)[:25]]
    cands += [c for c in ablar(build, campo, trios, a.threads) if c and c["sobre_sub"] >= 1.08]
    substitutos(build, campo, cands, soz, a.threads); diz(f"{len(cands)} candidatas com substitutos medidos")
    _, bs = medir(build, campo, [{"pecas": c["pecas"], "build": True} for c in cands], a.threads)
    def guarda(cb):
        c, b = cb
        if not b.get("build"): return
        r = rodar(b["build"]); c["avisos"] = [x for x in guardas.verificar(rolado(b["build"]), r, (build, ctx)) if x["codigo"] not in ("no_desconectado", "pontos_demais")]
    with ThreadPoolExecutor(4) as ex: list(ex.map(guarda, zip(cands, bs)))
    info = {s["chave"]: s for s in soz}
    for c in cands:
        c["pontos"] = sum((info.get(k, {}).get("info") or {}).get("pontos") or 0 for k in c["pecas"])
        c["nao_lido"] = [f"{curto(k)}: {l}" for k in c["pecas"] for l in (info.get(k, {}).get("nao_modelado") or [])][:6]
        ler_texto(c, textos, info)
    outras_builds(cands, campo, (build["class"], build.get("ascendancy"), skill), a.outras); diz("outras builds medidas")
    ordem = lambda c: (veredito(c)[0] == "cai", veredito(c)[0] == "só nesta build", veredito(c)[0] == "ler o texto antes", -min(c["sobre_sub"], c["sinergia"] or 9) * c["ganho"] ** .5)
    cands.sort(key=ordem); pob0 = None
    if a.pob:
        pts = pontes(build, campo, est) + nos_nao_lidos(soz, [c for c in cands if veredito(c)[0] != "cai"]); vivas = [c for c in cands if veredito(c)[0] != "cai"][:a.pob]
        pob0 = conferir_pob(build, campo, vivas + pts); diz("PoB conferido")
        for c in pts:
            p_ = c["pob"]
            if p_.get("ganho") and p_["sobre_sub"] >= 1.08:
                c.update(ganho=p_["ganho"], sobre_sub=p_["sobre_sub"], sub=p_["ganho"] / p_["sobre_sub"], sub_pecas=[], sinergia=None, outras={"cabe": 0, "vale": 0, "builds": []}, nao_lido=[],
                         pontos=sum((info.get(k, {}).get("info") or {}).get("pontos") or 0 for k in c["pecas"])); ler_texto(c, textos, info)
                cands.append(c)
    reg = RAIZ / "private/interacoes.json"; reg = ler(reg) if reg.exists() else []
    for c in cands:
        c["veredito"], c["motivos"] = veredito(c)
        c["registro"] = [r["nome"] for r in reg if all(curto(k).lower() in json.dumps(r, ensure_ascii=False).lower() for k in c["pecas"])]
    cands.sort(key=ordem)
    unread = [{"peca": s["chave"], "linhas": l[:3]} for s in soz if s["estado"] != "recusado pela skill" and (s["ganho"] or 0) < .02
              and (l := texto_nao_lido(s))]
    unread.sort(key=lambda x: x["peca"].split(":")[0] not in ("ascendancy", "keystone"))
    out = {"nome": nome, "skill": skill, "classe": build["class"], "ascendencia": build.get("ascendancy"), "nivel": build["level"], "campo": campo, "config": build["config"], "supports_postos": postos,
           "contexto": {"motor": ctx["output"].get(campo), "pob": pob0}, "varredura": {k: p[k] for k in ("medidos", "total", "completo", "segundos")},
           "candidatas": cands, "estados": est, "nao_lidas": unread, "segundos": round(time.time() - t0)}
    gravar(saida / "resultado.json", out); (saida / "relatorio.md").write_text(relatorio(out), "utf8"); diz(f"pronto: {saida / 'relatorio.md'}")
    return out


def relatorio(o):
    v = o["varredura"]; c0 = o["contexto"]; n = Counter(c["veredito"] for c in o["candidatas"])
    L = [f"# Caçada: {o['skill']} ({o['ascendencia'] or o['classe']}, L{o['nivel']})", "",
         f"Campo {o['campo']}; config {json.dumps(o['config'], ensure_ascii=False)}. Supports trocados na base antes de medir: {', '.join(o['supports_postos']) or 'nenhum'}. Contexto: {c0['motor']:.0f} no motor" + (f", {c0['pob']:.0f} no PoB." if c0["pob"] else "."),
         f"Pares medidos: {v['medidos']} de {v['total']}{'' if v['completo'] else ' (INCOMPLETO)'}. Tempo total: {o['segundos']} s.", "",
         "Nada foi testado no jogo. Contar quem joga a combinação no poe.ninja, pelo navegador, antes de chamar de inédita.", "",
         "Resultado: " + ", ".join(f"{q} {k}" for k, q in n.items()) + ".", ""]
    if c0["pob"] and abs(c0["pob"] / c0["motor"] - 1) > .03: L += [f"**Atenção:** motor e PoB diferem {100 * (c0['motor'] / c0['pob'] - 1):+.0f}% nesta build; confie nos fatores do PoB.", ""]
    for c in o["candidatas"]:
        if c["veredito"] == "cai": continue
        p, x = c.get("pob") or {}, c["outras"]
        L += [f"## {' + '.join(map(curto, c['pecas']))}: {c['veredito']}", "",
              (f"- Motor não lê a ponte ({c['estado']}); a medida é do PoB." if c.get("estado") else f"- Motor: todo {txt(c['ganho'])}, melhor subconjunto {txt(c['sub'])}, sinergia {txt(c['sinergia'])}.") + (f" PoB: todo {txt(p['ganho'])}, {txt(p['sobre_sub'])} sobre o melhor subconjunto." if p.get("ganho") else f" PoB: {p.get('erro', 'não conferida')}."),
              ("- Outras builds: não medida." if c.get("estado") else f"- Outras builds: cabe em {x['cabe']}, repete-se em {x['vale']}.") + (f" Custo de árvore: {c['pontos']} pontos, não descontados." if c["pontos"] else "")]
        if c["registro"]: L.append(f"- Já no registro: {'; '.join(c['registro'])}.")
        if s := c.get("substituto"): L.append("- Melhor substituto comum: " + "; ".join(f"{curto(q['por'])} por {curto(k)} dá {txt(q['ganho'])}" for k, q in s.items()) + ".")
        L += [f"- {'Ressalva' if a['nivel'] == 'alerta' else 'A pagar'}: {a['msg']}" for a in c.get("avisos", [])[:6]]
        L += [f"- Ler antes de acreditar: {l}" for l in c.get("restricoes", [])]
        L += [f"- O motor não lê: {l}" for l in c["nao_lido"][:4]]; L.append("")
    L += ["## Caíram", ""] + [f"- {' + '.join(map(curto, c['pecas']))} ({txt(c['ganho'])}): {c['motivos'][0]}" for c in o["candidatas"] if c["veredito"] == "cai"]
    L += ["", "## Leem um estado que falta à build", "", "Ganho com o estado ligado à mão. Produtor vem do texto: conferir se funciona nesta skill.", ""]
    for e in o["estados"]:
        L.append(f"- **{e['estado']}**: leem {', '.join(f'''{curto(x['peca'])} ({txt(x['sem'])} para {txt(x['com'])})''' for x in e["leitores"][:6])}. Produzem: {', '.join(map(curto, e['produtores'][:8])) or 'nenhum texto achado'}.")
    L += ["", f"## Peças que o motor não lê ({len(o['nao_lidas'])})", "", "Podem valer e não aparecem acima. Ler o texto e medir no PoB.", ""]
    L += [f"- {x['peca'].split('#')[0]}: {' / '.join(x['linhas'])}" for x in o["nao_lidas"][:60]]
    return "\n".join(L) + "\n"


def main():
    sys.stdout.reconfigure(encoding="utf8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--build"); p.add_argument("--xml"); p.add_argument("--nome"); p.add_argument("--campo", default="TotalDPS", help="AverageDamage para skill usada poucas vezes")
    p.add_argument("--segundos", type=int, default=300, help="teto da varredura de pares"); p.add_argument("--threads", type=int, default=6)
    p.add_argument("--finalistas", type=int, default=90); p.add_argument("--pob", type=int, default=8, help="quantas conferir no PoB (0 = nenhuma)")
    p.add_argument("--outras", type=int, default=99, help="em quantas outras builds repetir"); p.add_argument("--sem-ajuste", action="store_true", help="não troca os supports fracos da base"); p.add_argument("--reusar", action="store_true", help="usa a varredura já gravada desta caçada")
    a = p.parse_args()
    if bool(a.build) == bool(a.xml): p.error("passe --build ou --xml")
    build = inimigo(ler(a.build)) if a.build else importar(a.xml)
    nome = re.sub(r"[^\w-]+", "-", a.nome or Path(a.build or a.xml).stem); saida = RAIZ / "private/busca/cacas" / nome; saida.mkdir(parents=True, exist_ok=True)
    gravar(saida / "build.json", build); o = cacar(build, a.campo, saida, nome, a)
    for c in [c for c in o["candidatas"] if c["veredito"] != "cai"][:10]: print(f"  {c['veredito']:>17}  {txt(c['ganho'])} (sub {txt(c['sub'])})  {' + '.join(map(curto, c['pecas']))}")


if __name__ == "__main__": main()
