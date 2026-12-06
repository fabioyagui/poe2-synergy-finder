"""Importar um guia de build do Mobalytics (PoE 2) para os dois modelos do projeto (pedido do autor, 2026-12-05).

Entrada: o documento bruto do guia (`__PRELOADED_STATE__` da página, lido pelo overlay numa janela escondida: o site
devolve 403 a qualquer cliente que não seja um navegador). Saída:
1. o guia do overlay (`overlay/renderer/data/guides.js`, gerado por `overlay/tools/guia.py` a partir do bruto gravado em
   `overlay/tools/cache/guias/<slug>.json`): gems por ato, ordem dos notáveis, gear, regex e escolhas de quest;
2. a build por etapas (`builds-teste/<slug>/`, `lab stages`): classe e ascendência do guia, a árvore de cada ato alocada
   na ordem dos atos (as etapas cortam pelo orçamento de pontos), gems por ato como blocos `{nível: grupos}` (Ato 1 = L1,
   Ato 2 = L16, Ato 3 = L33, Ato 4+ = L46, os mesmos níveis de início de ato de `stages.RESIST_PENALTY`), e o gear do
   guia como bases brancas (degrau 1) a partir do nível do ato.

O que o guia diz e o PoB não recebe fica em `avisos`: gems que o catálogo não conhece, nós que o PoB podou, itens únicos
(degrau 4, não entram no gear da etapa) e a escolha dos nós "+5 a qualquer atributo" (as etapas escolhem sozinhas pelas
exigências). Os números das etapas são do PoB; o texto do autor do guia não é copiado.
"""
from __future__ import annotations

import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path

from . import data, stages
from .engine import normal

PROJECT = Path(__file__).resolve().parents[2]
OVERLAY = PROJECT / "overlay"
GUIA_PY = OVERLAY / "tools" / "guia.py"
RAW_DIR = OVERLAY / "tools" / "cache" / "guias"
# nível de personagem em que cada ato começa (stages.RESIST_PENALTY: 1 / 16 / 33 / 46 / 54 Interlúdios)
ACT_LEVEL = {1: 1, 2: 16, 3: 33, 4: 46, 5: 54}
# etapas da build importada: o fim de cada ato (A1 15, A2 32, A3 45, A4 53, Interlúdios 64) e depois as faixas padrão
GUIDE_LEVELS = (15, 32, 45, 53, 64, 75, 90)
# slot do guia -> slot do PoB
SLOT = {"helmet": "Helmet", "body": "Body Armour", "gloves": "Gloves", "boots": "Boots", "amulet": "Amulet", "leftRing": "Ring 1", "rightRing": "Ring 2", "belt": "Belt"}
_URL = re.compile(r"mobalytics\.gg/poe-2/builds/([a-z0-9-]+)", re.I)


def slug_of(url: str) -> str:
    m = _URL.search(str(url or ""))
    if not m:
        raise ValueError("link inválido: esperado https://mobalytics.gg/poe-2/builds/<slug>")
    return m.group(1).lower()


def _guia():
    """O conversor do overlay (`tools/guia.py`), carregado pelo caminho: a lógica de ler o documento fica num lugar só."""
    spec = importlib.util.spec_from_file_location("guia_overlay", GUIA_PY)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def gem_name(slug_or_name: str) -> str | None:
    """Nome de gem do PoB a partir do slug do site ("unleash-2" -> Unleash, "zenith-ii" -> Zenith II); None se o PoB não a tem."""
    raw = str(slug_or_name or "").strip()
    if not raw:
        return None
    cands = [raw]
    if "-" in raw and " " not in raw:
        g = _guia()
        cands += [g.slug_name(re.sub(r"-\d+$", "", raw)), g.slug_name(raw)]
    for c in cands:
        info = data.gem_info(c)
        if info:
            return info["name"]
    return None


def plan_from_doc(doc: dict, slug: str) -> dict:
    """O guia como plano do lab: classe, ascendência, e por variante (ato) gems, nós, gear e avisos."""
    g = _guia()
    conv = g.convert(slug, doc)
    by_id = {b["id"]: b for b in ((doc.get("data") or {}).get("buildVariants") or {}).get("values") or []}
    titles = {}
    for c in doc.get("content") or []:
        for v in (c.get("data") or {}).get("childrenVariants") or []:
            titles[v.get("id")] = v.get("title") or ""
    avisos = []
    variants = []
    for vid, b in by_id.items():
        title = titles.get(vid, "")
        act = g.act_of(title) or (1 if not variants else None)
        if act is None:
            avisos.append(f"variante {title or vid!r} sem ato no título: ignorada")
            continue
        sg = b.get("skillGems") or {}
        groups = []
        for row in sg.get("gems") or []:
            a = row.get("activeSkill") or {}
            if not a.get("name") or row.get("grantedByWeaponSet"):
                continue
            if row.get("weaponSet"):
                # Skill presa a um set de armas (LexD: Mace Strike em dupla empunhadura no set 2). Entra no grupo; o lab
                # mede com o set 1 equipado, então o número dessa skill na etapa vale só como piso.
                avisos.append(f"{title}: {a['name']} no set {str(row['weaponSet'])[-1]} de armas; o lab mede com o set 1")
            names = []
            for x in [a.get("name") or a.get("gemSlug")] + [s.get("gemSlug") for s in row.get("subSkills") or []]:
                n = gem_name(x)
                if n:
                    names.append(n)
                else:
                    avisos.append(f"{title}: gem {x!r} não está no PoB instalado; fora do grupo")
            if names:
                groups.append(names)
        pt = b.get("passiveTree") or {}
        ids = lambda key: [int(s.split("-")[-1]) for s in ((pt.get(key) or {}).get("selectedSlugs") or []) if str(s).rsplit("-", 1)[-1].isdigit()]
        eq = b.get("equipment") or {}
        gear = []
        def item(slot_pob, ci):
            if not ci or not ci.get("name"):
                return
            if ci.get("isUnique"):
                avisos.append(f"{title}: {ci['name']} é unique (degrau 4): não entra no gear da etapa, fica como meta")
                return
            gear.append({"slot": slot_pob, "base": ci["name"]})
        for key, slot_pob in SLOT.items():
            item(slot_pob, (eq.get(key) or {}).get("commonItem"))
        mh = (eq.get("mainHand") or {}).get("set1") or {}
        item("Weapon 1", mh.get("commonItem"))
        if not mh.get("blocksOffHand"):
            item("Weapon 2", ((eq.get("offHand") or {}).get("set1") or {}).get("commonItem"))
        cv = next((v for v in conv["variants"] if v.get("title") == title), {})
        variants.append({"id": vid, "titulo": title, "ato": act, "nivel": ACT_LEVEL.get(act, 1), "gems": groups,
                         "nos": ids("mainTree"), "nos_asc": ids("ascendancyTree"), "gear": gear,
                         "nomes": list((cv.get("tree") or {}).get("ord") or []), "nomes_asc": list((cv.get("tree") or {}).get("asc") or []),
                         "regex": cv.get("regex")})
    variants.sort(key=lambda v: v["nivel"])
    return {"slug": slug, "nome": conv["name"], "autor": conv["author"], "classe": conv["cls"], "ascendencia": conv["asc"],
            "atualizado": conv["updated"], "variantes": variants, "avisos": avisos, "guia": conv}


def write_raw(doc: dict, slug: str) -> Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    f = RAW_DIR / f"{slug}.json"
    f.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
    return f


def regenerate_guides() -> str:
    """Roda `tools/guia.py` do overlay: guides.js ganha (ou atualiza) o guia. Devolve a saída do script."""
    r = subprocess.run([sys.executable, "-I", str(GUIA_PY)], cwd=str(OVERLAY), capture_output=True, text=True, encoding="utf-8", timeout=120)
    if r.returncode != 0:
        raise RuntimeError("tools/guia.py falhou: " + (r.stdout + r.stderr).strip()[-400:])
    return r.stdout.strip()


def build_stages(plan: dict, name: str | None = None, levels=None) -> dict:
    """Abre a build do guia no lab, aloca a árvore ato a ato, e roda `stages` com gems e gear por ato."""
    from . import service
    service._require_engine()
    name = name or plan["slug"]
    avisos = list(plan.get("avisos") or [])
    bases = data.all_bases()
    with service._lock:
        if service._session is not None:
            raise RuntimeError("há uma sessão de lab aberta: feche-a (lab close) antes de importar o guia")
        # reimportar o mesmo guia: as etapas da importação anterior saem (o juiz lê a pasta inteira)
        folder = Path(service.EXPORT_DIR) / stages.safe_name(name)
        for f in list(folder.glob("L*.xml")) + list(folder.glob("L*.codigo-pob.txt")) if folder.is_dir() else []:
            f.unlink()
        service.act_open({"from": "new", "class": plan["classe"], "ascendancy": plan.get("ascendencia") or "", "level": 1, "name": name})
        try:
            tc = service._session["lab"].tree_context()
            ctx = {n["id"]: n for n in tc["nodes"]}
            tree_ver = tc.get("tree_version") or "?"
            by_name: dict[str, list[int]] = {}
            for n in tc["nodes"]:
                by_name.setdefault(str(n.get("name") or ""), []).append(n["id"])
            have = set()
            for v in plan["variantes"]:
                ids_all = v["nos"] + v["nos_asc"]
                # Os ids do site valem para a árvore da versão do guia. Entre patches a GGG renumera nós, e um id do guia pode
                # cair em outro nó do PoB instalado: conferir pelos nomes dos notáveis que o guia lista (tree.ord + asc).
                # Nós trocáveis por classe (isSwitchable) vêm do motor já com o nome da opção da classe aberta (Druid: 6898 =
                # Guardian of the Wilds, não Relentless Vindicator); a 0_5 instalada é o export GGG 0.5.5, o mesmo do guia
                # (docs/2026-12-05-arvore-0_5_5-nos-trocaveis-guia.md).
                want = [x for x in v.get("nomes", []) + v.get("nomes_asc", []) if x]
                names_of_ids = {str(ctx[n].get("name") or "") for n in ids_all if n in ctx}
                hit = sum(1 for x in want if x in names_of_ids)
                if want and hit < 0.8 * len(want):
                    known = [x for x in want if x in by_name]
                    missing = [x for x in want if x not in by_name]
                    avisos.append(f"{v['titulo']}: os ids da árvore do guia não batem com a árvore do PoB instalado ({tree_ver}): só {hit} de "
                                  f"{len(want)} notáveis do guia caem nos ids; árvore montada pelos {len(known)} notáveis conhecidos pelo nome, com o "
                                  f"caminho que o PoB escolhe (não o do guia) [VERIFY]" + (f"; sem equivalente no PoB: {', '.join(missing)}" if missing else ""))
                    add = []
                    for x in known:
                        cands = [i for i in by_name[x] if i not in have]
                        if not cands:
                            continue
                        asc_wanted = x in v.get("nomes_asc", [])
                        pick = next((i for i in cands if bool(ctx[i].get("ascendancy")) == asc_wanted), cands[0])
                        add.append(pick)
                    if add:
                        out = service.act_allocate({"add": add, "path": True})
                        have |= set(add) | {n["id"] for n in service._session["lab"].tree_context()["nodes"] if n.get("allocated")}
                    continue
                add = [n for n in ids_all if n not in have and n in ctx]
                for n in ids_all:
                    if n not in ctx and n not in have:
                        avisos.append(f"{v['titulo']}: nó {n} não existe na árvore do PoB instalado (guia de outra versão): fora")
                        have.add(n)
                if not add:
                    continue
                # Encaixes de joia vazios reprovam no juiz (o guia não traz joia): primeiro sem eles; um encaixe só entra se
                # for caminho para outro nó do guia (o PoB poda o que perde a ligação, e aí o encaixe volta com os podados).
                sockets = [n for n in add if ctx[n].get("kind") == "Socket"]
                out = service.act_allocate({"add": [n for n in add if n not in sockets], "path": False})
                dropped = [d["id"] for d in out.get("dropped") or []]
                if dropped and sockets:
                    out = service.act_allocate({"add": sockets + dropped, "path": False})
                    avisos.append(f"{v['titulo']}: encaixe(s) de joia {sockets} do guia alocados como caminho, sem joia (o guia não traz joia)")
                elif sockets:
                    avisos.append(f"{v['titulo']}: encaixe(s) de joia {sockets} do guia ficam de fora até haver joia (o juiz reprova encaixe vazio)")
                have |= set(add)
                for d in out.get("dropped") or []:
                    avisos.append(f"{v['titulo']}: o PoB podou {d['name']} ({d['id']}): sem ligação com o início da classe")
            gems = {str(v["nivel"]): v["gems"] for v in plan["variantes"] if v["gems"]}
            # cada base entra no nível do ato ou no nível que ela exige, o que vier depois (o guia do ato mostra o gear do fim do ato)
            gear: dict[str, list] = {}
            for v in plan["variantes"]:
                for g in v["gear"]:
                    need = int((bases.get(g["base"]) or {}).get("level") or 1)
                    lvl = max(v["nivel"], need)
                    nota = "base do guia, branca" + (f" (exige nível {need}: entra no L{lvl})" if need > v["nivel"] else "")
                    gear.setdefault(str(lvl), []).append({"slot": g["slot"], "text": normal(g["base"]), "degrau": "1", "nota": nota})
            params = {"name": name, "trilha": "campanha", "gems": gems or None, "gear": gear or None,
                      "levels": list(levels or GUIDE_LEVELS), "etapa_na_troca": False}
            out = service.act_stages({k: v for k, v in params.items() if v is not None})
        finally:
            service.act_close({})
    j = out.get("juiz") or {}
    return {"ok": True, "pasta": out.get("pasta"), "loadouts": out.get("loadouts"), "etapas_md": out.get("etapas_md"), "nome": name,
            "classe": plan["classe"], "ascendencia": plan.get("ascendencia"), "aprovada": j.get("aprovada"), "nota": j.get("nota"),
            "etapas": [{"arquivo": e["arquivo"], "aprovada": e["aprovada"], "nota": e["nota"], "reprovas": e.get("reprovas") or []} for e in j.get("etapas") or []],
            "avisos": avisos + [str(a) for a in out.get("avisos") or []]}


def import_doc(doc: dict, url: str, name: str | None = None, stages_too: bool = True) -> dict:
    """Guia bruto -> cache do overlay + guides.js + (opcional) build por etapas. Devolve o resumo das duas saídas."""
    slug = slug_of(url)
    if not isinstance(doc, dict) or not (doc.get("data") or {}).get("buildVariants"):
        raise ValueError("documento do guia sem buildVariants: a página não trouxe o guia (login, layout novo ou link errado)")
    plan = plan_from_doc(doc, slug)
    write_raw(doc, slug)
    guides_out = regenerate_guides()
    out = {"ok": True, "slug": slug, "nome": plan["nome"], "autor": plan["autor"], "classe": plan["classe"], "ascendencia": plan["ascendencia"],
           "variantes": [{"titulo": v["titulo"], "nivel": v["nivel"], "gems": len(v["gems"]), "nos": len(v["nos"]) + len(v["nos_asc"]), "gear": len(v["gear"])} for v in plan["variantes"]],
           "guia": {"guides_js": str(OVERLAY / "renderer" / "data" / "guides.js"), "saida": guides_out}, "avisos": list(plan["avisos"])}
    if stages_too:
        st = build_stages(plan, name)
        out["etapas"] = st
        out["avisos"] = st["avisos"]
    return out
