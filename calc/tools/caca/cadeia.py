"""Ler, procurar e medir peças pelo nome numa build montada.

  python calc/tools/caca/cadeia.py --build ctx.json --ficha "Nome" ["Nome" ...]     texto e o que o motor não lê
  python calc/tools/caca/cadeia.py --build ctx.json --procura "regex"               peças cujo texto casa
  python calc/tools/caca/cadeia.py --build ctx.json --pecas "A" "B" ["C" "D"]       mede no motor e no PoB
`--build` aceita o JSON do Hideout ou um XML do PoB. Peça removida do jogo não aparece.
"""
import argparse, itertools, re, sys
import caca


def carregar(p):
    if str(p).lower().endswith(".xml"): return caca.importar(p)
    b = caca.ler(p); return caca.inimigo(b.get("build", b))


def achar(nome, soz):
    n = nome.lower(); exatas = [s for s in soz if n in (s["chave"].lower(), s["nome"].lower())]
    return exatas or [s for s in soz if n in s["nome"].lower()]


def ficha(s, textos):
    g = "?" if s["ganho"] is None else f"{s['ganho']:+.1%}"
    L = [f"{s['chave']}  [{s['tipo']}] sozinha {g}; {s['estado']}" + (f"; {s['info']['pontos']} ponto(s)" if s["info"].get("pontos") else "")]
    L += ["  " + l for l in textos.get(s["chave"], "(a skill recusa esta peça)").splitlines() if l.strip()]
    return "\n".join(L + [f"  MOTOR NÃO LÊ: {x}" for x in s["nao_modelado"]])


def medir(build, campo, chaves, pob=True):
    """Cada peça sozinha, o todo sem cada uma e o todo. No PoB o caminho até os nós entra também na base."""
    n = len(chaves); subs = sorted({tuple(sorted(c)) for k in {1, n - 1, n} if k for c in itertools.combinations(chaves, k)}, key=lambda s: (len(s), s))
    f0, rs = caca.medir(build, campo, [{"pecas": list(s), "build": True} for s in subs]); cs = [{"pecas": list(s)} for s in subs]
    if pob: caca.conferir_pob(build, campo, cs)
    return f0, [{"pecas": s, "motor": r["v"] / f0 if r["v"] and f0 else None, "motivo": r.get("motivo"), "pob": (c.get("pob") or {}).get("ganho"), "erro": (c.get("pob") or {}).get("erro"), "build": r.get("build")} for s, r, c in zip(subs, rs, cs)]


def main():
    sys.stdout.reconfigure(encoding="utf8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--build", required=True); p.add_argument("--campo", default="TotalDPS"); p.add_argument("--sem-pob", action="store_true"); p.add_argument("--max", type=int, default=25)
    g = p.add_mutually_exclusive_group(required=True); g.add_argument("--ficha", nargs="+"); g.add_argument("--procura"); g.add_argument("--pecas", nargs="+")
    a = p.parse_args(); b = carregar(a.build); soz = caca.buscar(b, a.campo, "--pairs", "none")["sozinhas"]; textos = caca.textos_das(soz)
    print(f"Build: {b['class']} {b.get('ascendancy')} L{b['level']}, {caca.principal(b)}, {a.campo}, config {b['config']}\n")
    if a.ficha:
        for n in a.ficha: print("\n".join(ficha(s, textos) for s in achar(n, soz)[:3]) or f"{n}: NÃO ENCONTRADA (removida, de outra ascendência, já na build, ou de tipo que o motor não troca)", "\n")
        return
    if a.procura:
        r = re.compile(a.procura, re.I); hs = [(s, [l.strip() for l in textos.get(s["chave"], "").splitlines() if r.search(l)]) for s in soz]; hs = [h for h in hs if h[1]]
        for s, ls in hs[:a.max]: print(f"{s['chave']}  {'NÃO LIDA' if s['nao_modelado'] else ''}\n  " + "\n  ".join(ls[:3]))
        print(f"\n{min(len(hs), a.max)} de {len(hs)} peças"); return
    chaves = []
    for n in a.pecas:
        s = achar(n, soz)
        if not s: sys.exit(f"{n}: NÃO ENCONTRADA")
        chaves.append(s[0]["chave"])
    if not 1 <= len(set(chaves)) <= 5: sys.exit("de 1 a 5 peças")
    _, ls = medir(b, a.campo, sorted(set(chaves)), not a.sem_pob); f = caca.txt
    for l in ls: print(f"motor {f(l['motor']):>7}  PoB {f(l['pob']):>7}  {' + '.join(map(caca.curto, l['pecas']))}" + (f"  ({l['motivo'] or l['erro']})" if l["motivo"] or l["erro"] else ""))
    todo = ls[-1]; col = "pob" if todo["pob"] else "motor"
    if todo[col] and len(ls) > 1:
        prod = 1
        for l in ls:
            if len(l["pecas"]) == 1: prod *= l[col] or 1
        print(f"\n{col}: todo {f(todo[col])}, sobre o melhor subconjunto medido {f(todo[col] / max(1, *[l[col] or 0 for l in ls[:-1]]))}, sobre o produto das sozinhas {f(todo[col] / prod)}")
    if todo["build"]:
        for x in caca.guardas.verificar(caca.rolado(todo["build"]), caca.rodar(todo["build"]), (caca.rolado(b), caca.rodar(b))):
            if x["codigo"] not in ("no_desconectado", "pontos_demais"): print(f"guarda [{x['nivel']}] {x['msg']}")


if __name__ == "__main__": main()
