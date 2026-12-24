"""Guardas contra falso positivo: `verificar(build, resultado, contexto=None) -> [avisos]`.

Aviso = {"codigo", "nivel": "barra"|"alerta", "msg"}. `barra` = o resultado não pode entrar em ranking; `alerta` = entra
com a ressalva. `contexto` = (build, resultado) sem a peça: quando dado, o que já existia no contexto não é cobrado da peça
(as builds reais importadas têm Spirit negativo por falta da recompensa de missão). `verificar_sinergia` cobra a conta de
uma cadeia a partir das medidas de todos os subconjuntos.
"""
import json, re
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
import uniques

RAIZ = Path(__file__).resolve().parents[3]
DADOS = RAIZ / "calc/gamedata/1.0"
MAX_SUPPORTS = 5
PONTOS_MISSAO = 24        # [VERIFY] pontos de passiva por missão; o juiz do Finder lê o QuestRewards.lua
MAX_ASC = 8
FOLGA = 1.25              # qualidade/catalisador e soma de linhas iguais
DUAS_MAOS = {"Bow", "Crossbow", "Staff", "Two Hand Axe", "Two Hand Mace", "Two Hand Sword", "Talisman"}
SLOT_TIPOS = {"Helmet": {"Helmet"}, "Body Armour": {"Body Armour"}, "Gloves": {"Gloves"}, "Boots": {"Boots"}, "Amulet": {"Amulet"},
              "Belt": {"Belt"}, "Ring 1": {"Ring"}, "Ring 2": {"Ring"}, "Ring 3": {"Ring"}}
NAO_ARMA = {"Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Belt", "Ring", "Jewel", "Flask", "Charm", "Quiver", "Focus", "Shield"}
# config -> palavra que algum texto da build precisa ter para a condição ter produtor
PRODUTOR = {"usePowerCharges": "power charge", "useFrenzyCharges": "frenzy charge", "useEnduranceCharges": "endurance charge",
            "conditionEnemyShocked": "shock|lightning", "conditionEnemyChilled": "chill|cold", "conditionEnemyFrozen": "freeze|frozen|cold",
            "conditionEnemyIgnited": "ignite|fire", "conditionEnemyBleeding": "bleed", "conditionEnemyPoisoned": "poison",
            "conditionEnemyArmourBroken": "break", "conditionEnemyBlinded": "blind", "conditionEnemyCursed": "curse|hex",
            "conditionEnemyIntimidated": "intimidat", "conditionEnemyUnnerved": "unnerv", "conditionEnemyMaimed": "maim",
            "conditionEnemyPinned": "pin", "conditionEnemyHeavyStunned": "stun|melee", "bannerPlanted": "banner|standard"}
NEUTRAS = re.compile(r"^(enemyIsBoss|enemyLevel|resistancePenalty|useSecondWeaponSet|active(Flask|Charm)\d|quest|customMods|"
                     r"DisableEHPGainOnBlock|ignoreJewelLimits|ailmentMode|companionInPresence)")
NUM = re.compile(r"-?\d+(?:\.\d+)?")

def _json(n): return json.loads((DADOS / n).read_text("utf8"))
def molde(l): return NUM.sub("#", re.sub(r"\s+", " ", l.replace("+", "")).strip().lower())
def nums(l): return [abs(float(x)) for x in NUM.findall(l.replace("+", ""))]

@lru_cache(None)
def dados():
    s, it, ps = _json("skills.json"), _json("items.json"), _json("passives.json")
    gems = defaultdict(list)
    for g in s["gems"].values(): gems[g["name"]].append(g)
    bases = {}
    for b in it["bases"].values():
        if b["name"] not in bases or bases[b["name"]].get("hidden"): bases[b["name"]] = b
    teto = {}
    def soma(l):
        m = molde(uniques.FAIXA.sub(lambda x: x[2], l)); v = nums(uniques.FAIXA.sub(lambda x: x[2] if abs(float(x[2])) > abs(float(x[1])) else x[1], l))
        t = teto.get(m); teto[m] = [max(a, b) for a, b in zip(t, v)] if t else v
    for m in it["mods"].values():
        for l in m["lines"]: soma(l)
    for r in it["runes"].values():
        for sl in r["slots"].values():
            for l in sl.get("lines") or []: soma(l)
    for b in bases.values():
        imp = b.get("implicit") or []
        for l in imp if isinstance(imp, list) else [imp]: soma(l)
    pj = json.loads((RAIZ / "data/pob/engine_config.json").read_text("utf8"))["pob_src_path"]
    viz, inicio = defaultdict(set), {}
    arv = json.loads((Path(pj) / "TreeData/1_0/tree.json").read_text("utf8"))["nodes"]
    for k, n in arv.items():
        if not k.isdigit(): continue
        for c in n.get("classesStart") or []: inicio[c] = int(k)
        for c in n.get("connections") or []: viz[int(k)].add(c["id"]); viz[c["id"]].add(int(k))
    return {"gems": gems, "skills": s["skills"], "bases": bases, "nomes": sorted(bases, key=len, reverse=True), "teto": teto,
            "nos": {n["id"]: n for n in (ps if isinstance(ps, list) else ps["nodes"])}, "viz": viz, "inicio": inicio,
            "asc": {a: c["name"] for c in _json("character.json")["classes"] for a in c["ascendancies"]}}

@lru_cache(4096)
def base_de(txt):
    ls = [l.strip() for l in txt.splitlines()][:4]
    for l in ls:
        if l in dados()["bases"]: return dados()["bases"][l]
    return next((dados()["bases"][n] for n in dados()["nomes"] for l in ls if re.search(rf"(^|\s){re.escape(n)}(\s|$)", l)), None)

def _aceita(sup, tipos):
    def exp(e):
        p = []
        for t in e:
            if t in ("AND", "OR") and len(p) > 1: b, a = p.pop(), p.pop(); p.append((a and b) if t == "AND" else (a or b))
            elif t == "NOT" and p: p.append(not p.pop())
            else: p.append(t in tipos)
        return p
    r, x = sup.get("require_skill_types") or [], sup.get("exclude_skill_types") or []
    return (not r or any(exp(r))) and not any(exp(x))

def _grupos(b, a):
    d, lin = dados(), Counter()
    main = (b.get("main") or {}).get("group", 1)
    for i, g in enumerate(b.get("skills") or [], 1):
        if g.get("enabled") is False or g.get("source"): continue
        gems = [x for x in g["gems"] if x.get("enabled", True)]
        infos = [(x, (d["gems"].get(x["name"]) or [None])[0]) for x in gems]
        sup = [(x, y) for x, y in infos if y and y["gem_type"] == "Support"]
        ativas = [(x, y) for x, y in infos if y and y["gem_type"] != "Support"]
        if len(sup) > MAX_SUPPORTS: a("supports_demais", "barra", f"grupo {i}: {len(sup)} supports, teto {MAX_SUPPORTS}")
        fam = Counter(y.get("gem_family") or x["name"] for x, y in sup)
        for f, n in fam.items():
            if n > 1: a("familia_repetida", "barra", f"grupo {i}: {n} supports da família {f}")
        for x, y in infos:
            if y is None and i == main and not x["name"].endswith("Player"): a("gem_desconhecida", "barra", f"grupo {i}: {x['name']} não existe nos dados")
        for x, y in sup:
            e = d["skills"].get(y["granted_effect_id"]) or {}
            if e.get("is_lineage"): lin[x["name"]] += 1
            if ativas:
                tipos = set().union(*[set(d["skills"].get(z, {}).get("skill_types") or []) | set(d["skills"].get(z, {}).get("minion_skill_types") or [])
                                      for _, w in ativas for z in [w["granted_effect_id"], *(w.get("additional_granted_effect_ids") or [])]])
                tipos |= {t for _, w in sup for t in d["skills"].get(w["granted_effect_id"], {}).get("add_skill_types") or []}
                if tipos and not _aceita(e, tipos): a("support_incompativel", "alerta", f"grupo {i}: {x['name']} não apoia {ativas[0][0]['name']} (o motor ignora calado)")
        for x, y in ativas:
            lv = x.get("level", 1)
            if lv > 21 or x.get("quality", 0) > 23: a("gem_impossivel", "barra", f"{x['name']} nível {lv} qualidade {x.get('quality', 0)} (teto 21/23 [VERIFY])")
            r = next((l["level_requirement"] for l in d["skills"].get(y["granted_effect_id"], {}).get("levels") or [] if l["level"] == min(lv, 20)), 0)
            if r > b["level"]: a("nivel_gem", "barra", f"{x['name']} nível {lv} pede personagem {r}; a build tem {b['level']}")
    for n, q in lin.items():
        if q > 1: a("lineage_repetida", "barra", f"{n} em {q} grupos; uma cópia por personagem")

def _itens(b, a):
    d, tipo, limites = dados(), {}, Counter()
    for s, n in Counter(i["slot"] for i in b.get("items") or []).items():
        if n > 1: a("slot_duplicado", "barra", f"{n} itens em {s}: o motor usa o primeiro da lista e ignora o outro")
    for i in b.get("items") or []:
        s, t = i["slot"], i.get("text") or ""
        base = base_de(t)
        if not base: a("base_desconhecida", "alerta", f"{s}: base não reconhecida"); continue
        tp = tipo.setdefault(s, base["type"])
        ok = SLOT_TIPOS.get(s)
        if (ok and tp not in ok) or (s.startswith("Weapon 1") and tp in NAO_ARMA) or (s.startswith("Weapon 2") and tp in NAO_ARMA - {"Quiver", "Focus", "Shield"}):
            a("slot_errado", "barra", f"{base['name']} ({tp}) em {s}: o motor aceita sem aviso")
        if not s.startswith(("Flask", "Charm")) and ((base.get("req") or {}).get("level") or 0) > b["level"]: a("nivel_item", "barra", f"{s}: {base['name']} pede nível {base['req']['level']}")
        nome = next((l.strip() for l in t.splitlines()[1:3] if l.strip() in uniques.blocos()), None) if re.search("rarity: unique", t, re.I) else None
        if nome:
            lim = next((l for l in uniques.blocos()[nome] if l.startswith("Limited to")), None)
            if lim: limites[(nome, int(nums(lim)[0]))] += 1
        elif re.search("rarity: unique", t, re.I): a("unique_desconhecido", "alerta", f"{s}: unique fora dos dados do PoB")
        _linhas(s, t, nome, a)
    for (n, l), q in limites.items():
        if q > l: a("limite_unique", "barra", f"{n}: {q} cópias, limite {l}")
    for x in ("", " Swap"):
        w, o = tipo.get("Weapon 1" + x), tipo.get("Weapon 2" + x)
        if w in DUAS_MAOS and o and not (w == "Bow" and o == "Quiver"):
            giants = any("Giant's Blood" == (dados()["nos"].get(n) or {}).get("name") for n in b.get("passives") or [])
            if not (giants and w.startswith("Two Hand")): a("duas_maos", "barra", f"{w} com {o} na outra mão: o motor soma os dois sem aviso")

def _linhas(slot, t, nome, a):
    d, atual, antigo = dados(), {}, set()
    if nome:
        for r in (0, 1):
            for l in uniques.linhas(nome, r)[1]:
                m, v = molde(l), nums(l); atual[m] = [max(p, q) for p, q in zip(atual.get(m, v), v)]
        antigo = {molde(uniques.FAIXA.sub(lambda x: x[2], re.sub(r"\{[^}]*\}", "", l))) for l in uniques.blocos()[nome]} - set(atual)
    for l in t.splitlines()[2:]:
        l = re.sub(r"\{[^}]*\}|\((?:rune|implicit|enchant|crafted|fractured|desecrated|augmented)\)", "", l).strip()
        m, v = molde(l), nums(l)
        if not v or ":" in l or l.startswith("Requires Level"): continue
        if m in antigo and m not in d["teto"]: a("unique_antigo", "barra", f"{slot}: {nome}: linha de versão antiga: {l}"); continue
        if m in antigo: a("unique_antigo", "alerta", f"{slot}: {nome}: linha de versão antiga ou runa: {l}"); continue
        tetos = [x for x in (atual.get(m), None if nome and m in atual else d["teto"].get(m)) if x]
        if tetos and all(any(p > q * FOLGA + 1 for p, q in zip(v, x)) for x in tetos):
            a("rolagem_impossivel", "barra" if any(p > 2 * q for x in tetos for p, q in zip(v, x)) else "alerta", f"{slot}: {l} (teto {tetos[0]})")
        elif not tetos: a("linha_sem_fonte", "alerta", f"{slot}: nenhum mod do jogo dá: {l}")

def _arvore(b, a, ctx=None):
    d = dados(); ids = set(b.get("passives") or [])
    asc = [d["nos"][n] for n in ids if n in d["nos"] and d["nos"][n].get("ascendancy")]
    fora = {n["ascendancy"] for n in asc} - {b.get("ascendancy")}
    if fora: a("ascendencia_alheia", "barra", f"nós de {', '.join(sorted(fora))} numa build {b.get('ascendancy')}: o motor aplica")
    if b.get("ascendancy") and d["asc"].get(b["ascendancy"]) not in (None, b["class"]): a("ascendencia_alheia", "barra", f"{b['ascendancy']} não é de {b['class']}")
    normais = {n for n in ids if n in d["nos"] and not d["nos"][n].get("ascendancy")}
    teto = b["level"] - 1 + PONTOS_MISSAO
    # pontos por conjunto de armas e ungidos não vêm marcados na build: até +24 é alerta
    if len(normais) > teto: a("pontos_demais", "barra" if len(normais) > teto + 24 else "alerta", f"{len(normais)} passivas; nível {b['level']} dá {teto} [VERIFY], fora os pontos por conjunto de armas")
    if len(asc) > MAX_ASC + 4: a("pontos_demais", "barra", f"{len(asc)} nós de ascendência")
    ini = d["inicio"].get(b["class"])
    if normais and ini:
        def soltos(c):
            v, f = {ini}, [ini]
            while f:
                for x in d["viz"][f.pop()]:
                    if x in c and x not in v: v.add(x); f.append(x)
            return c - v
        s = soltos(normais)
        if ctx: s -= soltos({n for n in ctx.get("passives") or [] if n in normais})
        if s: a("no_desconectado", "barra", f"{len(s)} nós sem caminho até o início ({', '.join(d['nos'][n]['name'] for n in sorted(s)[:4])}): custo em pontos não pago")

def _config(b, a):
    d, cfg = dados(), b.get("config") or {}
    if "enemyIsBoss" not in cfg: a("inimigo_implicito", "alerta", "enemyIsBoss ausente: vale o padrão do motor; não comparar com medida que o declara")
    txt = [i.get("text") or "" for i in b.get("items") or []]
    txt += [s.get("text") or "" for n in b.get("passives") or [] if n in d["nos"] for s in d["nos"][n]["stats"]]
    for g in b.get("skills") or []:
        for x in g["gems"]:
            for y in d["gems"].get(x["name"]) or []:
                e = d["skills"].get(y["granted_effect_id"]) or {}
                txt += [x["name"], e.get("description") or "", " ".join(y.get("tags") or [])]
    txt = "\n".join(txt).lower()
    for k, v in cfg.items():
        if NEUTRAS.match(k) or v in (False, 0, None, "", "None"): continue
        if re.match(r"enemy(Fire|Cold|Lightning|Chaos)Resist|enemyArmour|enemyEvasion|enemyPhysicalReduction", k): a("inimigo_editado", "barra", f"{k}={v}: defesa do inimigo posta à mão")
        elif re.match(r"override|conditionShockEffect|conditionChillEffect", k): a("config_forcada", "barra", f"{k}={v}: quantidade posta à mão")
        elif k in PRODUTOR:
            if not re.search(PRODUTOR[k], txt): a("condicao_sem_produtor", "barra", f"{k} ligada e nada na build cita {PRODUTOR[k]}")
            else: a("condicao_ligada", "alerta", f"{k}: há texto que a cita; chance e tempo ativo não foram conferidos")
        else: a("condicao_ligada", "alerta", f"{k}={v}: sem conferência de produtor")
    if b.get("mods"): a("mods_soltos", "barra", f"{len(b['mods'])} modificadores postos direto: sem item, nó nem custo")

def _saida(b, r, a):
    o = r.get("output") or {}; g = lambda k: o.get(k) or 0
    if not any(o.get(k) is not None for k in ("AverageDamage", "TotalDPS")) and not r.get("minions"): a("sem_medida", "barra", "o motor não escreveu dano: ausente não é zero")
    vida, es = g("Life"), g("EnergyShield")
    if g("ManaCost") > g("Mana"): a("custo_impossivel", "barra", f"ManaCost {g('ManaCost'):.0f} > Mana {g('Mana'):.0f}")
    lc = g("LifeCost") + vida * g("LifePercentCost") / 100
    if lc >= vida > 0: a("custo_impossivel", "barra", f"LifeCost {lc:.0f} >= Life {vida:.0f}")
    elif lc > .25 * vida > 0: a("custo_alto", "alerta", f"LifeCost {lc:.0f} = {100 * lc / vida:.0f}% da vida por uso")
    for rec, pool in (("Life", vida), ("Mana", g("Mana"))):
        gasto = g(rec + "PerSecondCost") + (vida * g("LifePercentPerSecondCost") / 100 if rec == "Life" else 0)
        volta = max(g(rec + "RegenRecovery"), 0) + g(rec + "LeechGainRate") + g(rec + "OnHitRate")
        if pool and gasto > volta and pool / (gasto - volta) < 4: a("custo_insustentavel", "alerta", f"{rec}: gasta {gasto:.0f}/s, recupera {volta:.0f}/s, reserva {pool:.0f}: dura {pool / (gasto - volta):.1f} s")
    if g("SpiritUnreserved") < 0: a("spirit_negativo", "barra", f"SpiritUnreserved {g('SpiritUnreserved'):.0f}: o motor mantém os buffs ligados")
    for k in ("Life", "Mana"):
        if k + "Unreserved" in o and g(k + "Unreserved") < 0: a("reserva_negativa", "barra", f"{k}Unreserved {g(k + 'Unreserved'):.0f}")
    for k in ("Str", "Dex", "Int"):
        if g("Req" + k) > g(k): a("atributo_faltando", "barra", f"Req{k} {g('Req' + k):.0f} > {k} {g(k):.0f}: o motor não desliga a peça")
    if o.get("CombinedDPS") and o.get("TotalDPS") and abs(g("CombinedDPS") - g("AverageDamage")) < .01 * g("AverageDamage") and abs(g("CombinedDPS") - g("TotalDPS")) > .05 * g("TotalDPS"):
        a("campo_trocado", "alerta", "CombinedDPS vale AverageDamage nesta skill; não comparar com build em que vale DPS")
    for x in r.get("unmodelled") or []:
        s, w = x["source"], x["what"]
        if w.startswith("gem desconhecida") or "slot que o motor não veste" in w: a("peca_ignorada", "barra", f"{s}: {w}")
        elif s.startswith("Item:") and "dois itens" not in w: a("linha_nao_modelada", "alerta", f"{s}: {w}")
        elif "weapon is not usable" in w: a("arma_errada", "barra", w)

def verificar(build, resultado, contexto=None):
    av = []
    def correr(b, r, out, ctx=None):
        a = lambda c, n, m: out.append({"codigo": c, "nivel": n, "msg": m})
        _grupos(b, a); _itens(b, a); _arvore(b, a, ctx); _config(b, a); _saida(b, r, a)
    correr(build, resultado, av, contexto and contexto[0])
    if contexto:
        velho = []; correr(*contexto, velho); ja = Counter(); msgs = {x["msg"] for x in velho}
        so, sn = ((x.get("output") or {}).get("SpiritUnreserved") or 0 for x in (contexto[1], resultado))
        def novo(x):
            if x["codigo"] == "spirit_negativo": return sn < min(so, 0)
            return x["msg"] not in msgs
        av = [x for x in av if novo(x)]
    return av

def verificar_sinergia(valores, minimo=0.03):
    """valores: {frozenset(peças): dano} com todos os subconjuntos. Cobra: o todo tem de vencer o melhor subconjunto (não só
    o produto das sozinhas) e cada peça tem de render dentro do todo."""
    todo = max(valores, key=len); av = []; base = valores.get(frozenset())
    if not base: return [{"codigo": "base_zero", "nivel": "barra", "msg": "contexto sem dano: fator sem sentido"}]
    if len(valores) != 2 ** len(todo): av.append({"codigo": "subconjuntos_faltando", "nivel": "alerta", "msg": f"{len(valores)} de {2 ** len(todo)} medidos"})
    m = max((k for k in valores if k != todo), key=lambda k: valores[k])
    if valores[todo] < valores[m] * (1 + minimo): av.append({"codigo": "subconjunto_vence", "nivel": "barra", "msg": f"{sorted(m) or 'nada'} dá {valores[m]:.0f}; tudo dá {valores[todo]:.0f}"})
    for p in todo:
        s = valores.get(todo - {p})
        if s and valores[todo] < s * (1 + minimo): av.append({"codigo": "peca_inerte", "nivel": "alerta", "msg": f"{p} rende menos de {100 * minimo:.0f}% dentro do todo"})
    return av
