"""Gera renderer/data/guides.js: guias de build (Mobalytics ou do Finder) que o overlay mostra na aba Guia e na bússola.

Três fontes por guia:
  tools/cache/guias/<slug>.json   documento bruto baixado do site (fora do git). Baixar com:
                                  npx electron tools/guia/baixar.js mobalytics.gg/poe-2/builds/<slug> tools/cache/guias/<slug>.json
  tools/guia/<slug>.guia.json     guia pronto, no formato do guides.js, feito pelo Finder de uma build por etapas
                                  (python -m src.lab.guide_export builds-teste/<pasta>); sem ícones: recebe os dos
                                  outros guias pelo nome (fill_icons)
  tools/guia/<slug>.passos.json   passos da build escritos à mão, em português, presos à zona da rota (opcional)
                                  (também `atos.<n>.supports`: ordem de corte dos Uncut Support Gems, [support, skill, onde])

Do bruto saem só os dados: gemas e suportes por variante, ordem dos notáveis, prioridade de gear, regex da loja e as
recompensas de escolha. O texto do autor não é copiado: o que fazer e onde fica no arquivo de passos, resumido.
Sem o bruto no cache, o guia já gerado em guides.js é mantido como está.

Uso (na raiz do overlay):  python -I tools/guia.py
                           python -I tools/guia.py --remover <slug>   tira o guia de guides.js e move as fontes dele para
                                                                      tools/cache/guias/_removidos/ (dá para trazer de volta)
"""
import glob
import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "renderer", "data", "guides.js")
RAW = os.path.join(HERE, "cache", "guias")
STEPS = os.path.join(HERE, "guia")
AREAS_JS = os.path.join(ROOT, "renderer", "data", "areas.js")
ROMAN = {"i", "ii", "iii", "iv", "v"}
SMALL = {"of", "the", "to", "on", "and", "in"}
SKIP_SLOTS = {"flask1", "flask2", "charm1", "charm2", "charm3"}
# Só imagens da pasta do PoE 2 do CDN do site entram em guides.js; o painel as pede ao Finder (/api/pob/icon), que guarda em cache.
IMG_PREFIX = "https://cdn.mobalytics.gg/assets/poe-2/"


def img(u) -> str | None:
    u = str(u or "").split("?")[0]
    return u if u.startswith(IMG_PREFIX) and u.lower().rsplit(".", 1)[-1] in ("webp", "png", "jpg", "jpeg") else None


def text(n) -> str:
    """Texto rico do site (Lexical) em texto simples."""
    if n is None:
        return ""
    if isinstance(n, list):
        return "".join(text(x) for x in n)
    if "root" in n:
        return text(n["root"])
    if isinstance(n.get("value"), dict):
        return text(n["value"])
    t = n.get("type")
    if t == "text":
        return n.get("text", "")
    if t == "static-data-widget":
        return n.get("label") or n.get("id", "")
    s = "".join(text(x) for x in (n.get("children") or []))
    return s + "\n" if t in ("paragraph", "heading", "listitem", "quote") else s


def slug_name(slug: str) -> str:
    # "unleash-2": o site numera slugs repetidos; o número no fim não faz parte do nome ("zenith-ii" fica Zenith II)
    w = [x for x in re.sub(r"-\d+$", "", slug or "").split("-") if x]
    return " ".join(x.upper() if x in ROMAN else x if (x in SMALL and i) else x.capitalize() for i, x in enumerate(w))


def node_ids(slugs) -> list:
    """"node-6898" -> 6898 (ids da árvore da versão do guia; o Finder confere contra o tree.json do PoB instalado)."""
    out = []
    for s in slugs or []:
        m = re.fullmatch(r"node-(\d+)", str(s))
        if m:
            out.append(int(m.group(1)))
    return out


def act_of(title: str):
    m = re.match(r"\s*(?:act|ato)\s*([1-6])\b", title or "", re.I)
    if m:
        return int(m.group(1))
    return 5 if re.search(r"interlud", title or "", re.I) else None


# Regex da loja no texto do widget de equipamento. Um guia escreve "REGEX:" e a regex entre aspas na linha de baixo; outro
# escreve três partes entre aspas numa linha ("y: (r|m)" "\d+% i.+mov|..." "s: (am|ri)"), que o jogo aceita juntas.
# Vale a sequência de partes entre aspas mais longa que tem cara de regex (|, \d, .+ ou .*).
_RX_RUN = re.compile(r'(?:"[^"\n]{2,}"[ \t]*){1,4}')


def find_regex(t: str) -> str | None:
    best = None
    for m in _RX_RUN.finditer(t or ""):
        cand = m.group(0).strip()
        if re.search(r'\||\\d|\.\+|\.\*', cand) and (best is None or len(cand) > len(best)):
            best = cand
    return best


def variant(v: dict, b: dict, widgets: dict, icons: dict) -> dict:
    """Uma variante (ato) do guia. `icons` recebe nome -> URL de imagem de cada gema, suporte, base e nó que tiver uma."""
    def keep(name, url):
        u = img(url)
        if name and u and name not in icons:
            icons[name] = u
    sg = b.get("skillGems") or {}
    gems = []
    for g in sg.get("gems") or []:
        a = g.get("activeSkill") or {}
        if not a.get("name"):
            continue
        keep(a["name"], a.get("iconURL") or a.get("gemIconURL"))
        subs = []
        for x in g.get("subSkills") or []:
            sn = x.get("name") or slug_name(x.get("gemSlug"))
            keep(sn, x.get("iconURL"))
            subs.append(sn)
        row = {"n": a["name"], "sup": subs}
        if a.get("level"):
            row["lv"] = a["level"]
        if g.get("weaponSet"):
            row["set"] = 2 if str(g["weaponSet"]).endswith("2") else 1
        gems.append(row)
    pt = b.get("passiveTree") or {}
    mt = pt.get("mainTree") or {}
    asc = pt.get("ascendancyTree") or {}
    eq = b.get("equipment") or {}
    gear, seen = [], set()
    for p in eq.get("priorityList") or []:
        if p.get("isExcluded") or p.get("type") in SKIP_SLOTS or p["name"] in seen:
            continue
        seen.add(p["name"])
        gear.append(p["name"])
        keep(p["name"], p.get("iconURL"))
    # frascos e charms da variante: base e, quando o guia escreve, os afixos pedidos (o overlay mostra "o guia pede")
    flasks = []
    for slot in ("flask1", "flask2", "charm1", "charm2", "charm3"):
        e = eq.get(slot) or {}
        it = e.get("commonItem") or e.get("uniqueItem")
        if not it or not it.get("name"):
            continue
        row = {"slot": slot, "n": it["name"]}
        mods = [d.get("description") for d in it.get("explicitDescriptions") or [] if d.get("description")]
        if mods:
            row["mods"] = mods
        if e.get("uniqueItem"):
            row["unique"] = True
        flasks.append(row)
    regex = None
    for cid in v.get("childrenIds") or []:
        d = (widgets.get(cid) or {}).get("data") or {}
        regex = find_regex(text(d.get("descriptionPoeEquipment"))) or regex
    plist = mt.get("priorityList") or []
    for p in plist + (asc.get("priorityList") or []):
        keep(p.get("name"), p.get("iconURL"))
    return {
        "title": v.get("title") or "", "act": act_of(v.get("title")), "gems": gems,
        "req": {k: x for k, x in (sg.get("gemRequirements") or {}).items() if x},
        "tree": {"pts": len(mt.get("selectedSlugs") or []), "ord": [p["name"] for p in plist],
                 "ids": node_ids(mt.get("selectedSlugs")), "ascIds": node_ids(asc.get("selectedSlugs")),
                 "key": [p["name"] for p in plist if p.get("type") == "KEY_STONE"],
                 "asc": [p["name"] for p in asc.get("priorityList") or []], "ascPts": len(asc.get("selectedSlugs") or [])},
        "gear": gear, "regex": regex, "flasks": flasks,
    }


def convert(slug: str, doc: dict) -> dict:
    widgets = {c["id"]: c for c in doc.get("content") or []}
    by_id = {b["id"]: b for b in ((doc.get("data") or {}).get("buildVariants") or {}).get("values") or []}
    vs, icons = [], {}
    for c in doc.get("content") or []:
        for v in (c.get("data") or {}).get("childrenVariants") or []:
            if v.get("id") in by_id:
                vs.append(variant(v, by_id[v["id"]], widgets, icons))
    for i in range(1, len(vs)):   # ato sem regex propria: vale a do ato anterior (o guia escreve uma vez e segue)
        if not vs[i].get("regex") and vs[i - 1].get("regex"):
            vs[i]["regex"] = vs[i - 1]["regex"]
    if not vs:  # guia sem variantes: uma só
        vs = [variant({"title": "", "childrenIds": list(widgets)}, b, widgets, icons) for b in list(by_id.values())[:1]]
    tags = {t.get("groupSlug"): t.get("name") for t in ((doc.get("tags") or {}).get("data") or [])}
    tag_img = {t.get("groupSlug"): img(t.get("imageUrl")) for t in ((doc.get("tags") or {}).get("data") or [])}
    picks = []
    for q in ((doc.get("data") or {}).get("questRewards") or {}).get("quests") or []:
        qu, rw = q.get("quest") or {}, q.get("reward") or {}
        if len(qu.get("rewards") or []) > 1 and rw.get("bakedDescription"):
            picks.append({"act": act_of(qu.get("act")), "zone": qu.get("area"), "q": qu.get("name") or rw.get("name"), "pick": rw["bakedDescription"]})
    return {"name": (doc.get("data") or {}).get("name") or slug, "author": (doc.get("author") or {}).get("name") or "",
            "url": "https://mobalytics.gg/poe-2/builds/" + slug, "updated": (doc.get("updatedAt") or "")[:10],
            "cls": tags.get("class") or "", "asc": tags.get("ascendancy") or "", "variants": vs, "picks": picks,
            "img": {k: v for k, v in (("cls", tag_img.get("class")), ("asc", tag_img.get("ascendancy"))) if v}, "icons": icons}


def fill_icons(guides: dict) -> None:
    """Nome sem ícone num guia (gem, support, base ou nó) recebe o ícone que outro guia já traz para o mesmo
    nome; os guias do Finder (builds por etapas) chegam sem o que o RePoE não cobre."""
    pool = {}
    for g in guides.values():
        pool.update(g.get("icons") or {})
    for g in guides.values():
        icons = g.setdefault("icons", {})
        names = set()
        for v in g.get("variants") or []:
            for x in v.get("gems") or []:
                names.add(x.get("n"))
                names.update(x.get("sup") or [])
            names.update(v.get("gear") or [])
            names.update((v.get("tree") or {}).get("ord") or [])
            names.update((v.get("tree") or {}).get("asc") or [])
        for n in names:
            if n and n not in icons and n in pool:
                icons[n] = pool[n]


def load_old() -> dict:
    if not os.path.exists(OUT):
        return {}
    m = re.search(r"window\.GUIDES = (\{.*\});\s*$", io.open(OUT, encoding="utf8").read(), re.S)
    return json.loads(m.group(1)) if m else {}


def remove(slug: str, guides: dict) -> list:
    """Tira o guia: sai de `guides` e as fontes dele vão para a pasta _removidos (nada é apagado)."""
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]*", slug or ""):
        raise ValueError("slug inválido: %r" % slug)
    moved, bin_dir = [], os.path.join(RAW, "_removidos")
    for src in (os.path.join(RAW, slug + ".json"), os.path.join(RAW, slug + ".json.log"),
                os.path.join(STEPS, slug + ".guia.json"), os.path.join(STEPS, slug + ".passos.json")):
        if os.path.exists(src):
            os.makedirs(bin_dir, exist_ok=True)
            os.replace(src, os.path.join(bin_dir, os.path.basename(src)))
            moved.append(os.path.basename(src))
    if guides.pop(slug, None) is None and not moved:
        raise ValueError("guia não encontrado: " + slug)
    return moved


def main() -> int:
    areas = set(re.findall(r'"([A-Za-z0-9_]+)":\{"n":', io.open(AREAS_JS, encoding="utf8").read()))
    guides, errs = load_old(), []
    if "--remover" in sys.argv:
        try:
            slug = sys.argv[sys.argv.index("--remover") + 1]
            print("removido %s: %s" % (slug, ", ".join(remove(slug, guides)) or "só a entrada em guides.js"))
        except (IndexError, ValueError) as e:
            print("erro: %s" % (e if isinstance(e, ValueError) else "uso: --remover <slug>"))
            return 2
    for p in sorted(glob.glob(os.path.join(RAW, "*.json"))):
        slug = os.path.splitext(os.path.basename(p))[0]
        guides[slug] = convert(slug, json.load(io.open(p, encoding="utf8")))
    for p in sorted(glob.glob(os.path.join(STEPS, "*.guia.json"))):   # guias do Finder (builds por etapas)
        slug = os.path.basename(p)[:-len(".guia.json")]
        guides[slug] = json.load(io.open(p, encoding="utf8"))
    fill_icons(guides)
    for slug, g in guides.items():
        for k in ("steps", "play", "warn", "supOrd", "rot"):
            g.pop(k, None)
        sp = os.path.join(STEPS, slug + ".passos.json")
        if not os.path.exists(sp):
            continue
        st = json.load(io.open(sp, encoding="utf8"))
        g["steps"], g["play"] = {}, {}
        for act, blk in (st.get("atos") or {}).items():
            if blk.get("jogar"):
                g["play"][act] = blk["jogar"]
            if blk.get("supports"):   # ordem de corte dos Uncut Support Gems: [support, skill, onde cai]
                g.setdefault("supOrd", {})[act] = [{"n": x[0], "skill": x[1], "onde": x[2] if len(x) > 2 else ""} for x in blk["supports"]]
            rows = []
            for x in blk.get("passos") or []:
                if x.get("area") and x["area"] not in areas:
                    errs.append("%s ato %s: area desconhecida %s" % (slug, act, x["area"]))
                rows.append({k: x[k] for k in ("t", "area", "lvl", "se") if x.get(k)})
            g["steps"][act] = rows
        if st.get("aviso"):
            g["warn"] = st["aviso"]
        if st.get("rotacao"):   # ordem dos botões para o cartão da rotação (renderer/rot.js)
            g["rot"] = st["rotacao"]
    if errs:
        print("\n".join(errs))
        return 1
    head = ("// GERADO por tools/guia.py: não editar. Fontes: tools/cache/guias/*.json (site), tools/guia/*.guia.json "
            "(Finder, builds por etapas) e tools/guia/*.passos.json (passos).\n")
    body = json.dumps(guides, ensure_ascii=False, separators=(",", ":"))
    io.open(OUT, "w", encoding="utf8", newline="\n").write(head + "window.GUIDES = " + body + ";\n")
    for slug, g in guides.items():
        print("%s: %d variantes, %d passos, %d escolhas" % (slug, len(g["variants"]), sum(len(v) for v in (g.get("steps") or {}).values()), len(g["picks"])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
