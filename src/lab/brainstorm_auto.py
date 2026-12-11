"""Montar sozinho: o brainstorm feito pelo PoB, uma peça por vez (2026-12-06; foco em recursos desde 2026-12-07).

O autor escolhe só a skill. A montagem junta candidatos, mede cada um no PoB por cima do fluxo atual (`flow_runner`)
e põe no fluxo o que mais rende. Repete com o fluxo novo, porque uma peça muda o valor das outras: os supports de
veneno só valem depois que algo aplica veneno.

Dois focos:

- `recursos` (padrão): só a economia de recursos (método do josiahyeet). Os recursos são os do mapa de economia que a
  skill toca (gera, lê, gasta, escala). Candidatos são supports, nós de ascendência e, na trilha desbalanceada,
  uniques que tocam um recurso do fluxo. Peça que gera um recurso novo abre os que o leem e gastam; peça que lê um
  recurso sem gerador no fluxo abre os que o geram (busca do fim para o começo). Sem árvore, defesa ou dano genérico:
  isso vem depois. O relatório traz o livro de recursos: quem gera, quem gasta, o que fecha e o que falta.
- `completo`: as keywords do brainstorm (explorador), os supports que o jogo recomenda e, na desbalanceada, os uniques
  da arma. A árvore entra por último, numa fase própria (padrão 2 nós), salvo o nó que liga numa keyword aberta por
  outra peça escolhida.

Nos dois, a escolha premia a sinergia: além do ganho no fluxo, conta o que a peça ganha a mais por causa das peças já
escolhidas (ganho no fluxo menos o ganho sozinha). Cada escolha sai com as duas medidas.

É uma busca gulosa sobre o que o PoB modela, não um otimizador global. Nós de ascendência entram como linhas de mod
soltas (sem caminho nem classe trocada); linha que o PoB não lê fica fora e a peça sem nenhuma linha lida vira
conector a testar à mão.
"""
from __future__ import annotations

import re
import time
from datetime import date

from src.lab import brainstorm as bs

FOCOS = ("recursos", "completo")
CAPS = {"SUPPORT": 8, "ITEM": 5, "ARVORE": 5, "ASCENDENCIA": 4}  # foco completo: candidatos por keyword e grupo
RES_CAPS = {"SUPPORT": 8, "ASCENDENCIA": 6, "ITEM": 5}  # foco recursos: candidatos por recurso e grupo
GENERIC_TOTAL = 20  # keyword com mais opções que isso num grupo é genérica nele: só ligações fortes (relação, mapa, tag)
STRONG = 1  # força da ligação no explorador: 0 relação semântica ou aresta do mapa, 1 tag; acima, tipo, menção ou texto
NODE_KINDS = {"NOTABLE", "KEYSTONE"}
OPEN_VERBS = {"PRODUCES", "ENABLES", "GENERATES", "CREATES"}
SIDE_KEYWORDS = {"PoisonChance": "poison", "BleedChance": "bleeding", "IgniteDPS": "ignite"}  # 0 -> mais que 0 abre a keyword
FAMILY_KW = "arma da skill"
TRILHAS = ("starter", "desbalanceada")  # starter: supports, ascendência e nós (degraus 1 e 2); desbalanceada: + uniques e lineage
QUIET_RESOURCES = bs.GENERIC_RESOURCES | {"life", "mana", "energy shield", "spirit", "presence", "attack", "spell",
                                          "granted skill", "strength", "dexterity", "intelligence"}
MAX_TEXT_OPENS = 3  # peça que liga mais recursos que o dobro disso pelo texto é genérica: só abre os mais diretos
RECOMMENDED_KW = "recomendados pelo jogo"
# verbos do mapa de economia no foco recursos: o papel da peça no recurso e a ordem dos candidatos (mais direto antes)
ROLE = {"PRODUCES": "gera", "CONSUMES": "gasta", "READS": "lê", "REPLICATES": "replica", "UNLOCKS": "libera",
        "AMPLIFIES": "escala", "CONVERTS": "converte", "LIMITS": "limita"}
VERB_RANK = {"REPLICATES": 0, "CONSUMES": 0, "UNLOCKS": 1, "READS": 1, "PRODUCES": 2, "CONVERTS": 3, "AMPLIFIES": 4, "LIMITS": 5}
USE_ROLES = ("gasta", "lê", "replica", "libera")
USE_VERBS = {"CONSUMES", "READS", "REPLICATES", "UNLOCKS"}
SYNERGY_UP, SYNERGY_DOWN = 1.15, 0.7  # razão "no fluxo ÷ sozinha": acima, as peças se multiplicam; abaixo, dividem a mesma soma
CONNECTORS = 3  # skills que geram um recurso lido sem gerador no fluxo, sugeridas para testar à mão
TEXT_MAX = 240
# condições do jogo (src/lab/conditions.py): peça que pede uma condição sem gerador no fluxo é medida em par com quem a gera
PAIRS_PER_ROUND = 8  # medições de par por rodada
PAIR_PRODUCERS = 2  # geradores tentados por condição pedida
POTENTIAL_MAX = 6  # peças medidas com a condição ligada à mão (potencial, fora do fluxo)
POTENTIAL_EXTRA = 30  # segundos além do tempo para medir o potencial
_ON_YOU = re.compile(r"\b(?:to|on) you\b", re.I)


def cond_table(idx) -> dict:
    """{nome: condição do PoB com opção de config} do índice do brainstorm."""
    return {r["nome"]: r for r in (getattr(idx, "condicoes", None) or {}).get("pob", []) if r.get("config")}


def cond_key(row: dict) -> str | None:
    """Conceito do recurso cujo gerador liga a condição. Condição do próprio personagem com nome de ailment (Bleeding
    em você) não é gerada por quem aplica o ailment no inimigo."""
    rec = row.get("recurso")
    if not rec or (row["ator"] == "self" and rec in bs._ENEMY_STATES):
        return None
    return bs._concept(rec) or None


def cond_vars(row: dict) -> dict:
    from src.lab import conditions
    return conditions.config_values(row)


def _texto(item: dict) -> str:
    """Todas as linhas da peça (o ganho pode vir de qualquer uma delas), cortadas para caber na história."""
    t = " / ".join(dict.fromkeys(x for x in item.get("textos") or [] if x))
    return t if len(t) <= TEXT_MAX else t[:TEXT_MAX - 1].rstrip() + "…"


def _num(v: float) -> str:
    return f"{v:,.1f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _sgn(v: float) -> str:
    return ("+" if v > 0 else "−" if v < 0 else "±") + _num(abs(v)) + "%"


def _pct(a: float, b: float) -> float:
    if not b:
        return 100.0 if a > 0 else 0.0
    return round((a / b - 1) * 100, 1)


def _quiet(label: str) -> bool:
    return bs.plain(label) in QUIET_RESOURCES


def resource_links(item: dict) -> dict:
    """{conceito: (rótulo, {verbos})} das ligações da peça com recursos, sem os recursos genéricos (QUIET_RESOURCES)."""
    return bs.resource_links(item, QUIET_RESOURCES)


def synergy(gain: float, solo: float | None) -> float | None:
    """Razão do ganho no fluxo sobre o ganho sozinha (None quando sozinha não soma nada)."""
    return round(gain / solo, 2) if solo and solo > 0 else None


class Montagem:
    def __init__(self, lab, state: dict, family: str, cls: str, weapon: str | None, level: int, hyp_mods: str = "",
                 encaixes: int = bs.MAX_SUPPORTS, nos: int = 2, nos_ascendencia: int = 4, min_ganho: float = 3.0,
                 tempo: float = 300, trilha: str = "starter", foco: str = "recursos", progress=None, eco=None,
                 condicoes=(), ascendencia: str | None = None):
        if trilha not in TRILHAS:
            raise ValueError(f"trilha: {' ou '.join(TRILHAS)}")
        if foco not in FOCOS:
            raise ValueError(f"foco: {' ou '.join(FOCOS)}")
        self.trilha, self.foco = trilha, foco
        self.ascendancy = ascendencia or None  # personagem montado nela; só os nós dela entram como candidatos
        self.lab, self.state, self.family, self.cls, self.weapon, self.level = lab, state, family, cls, weapon, level
        self.skill = (state["nucleo"].get("skills") or [""])[0]
        if not self.skill:
            raise ValueError("o núcleo não tem skill")
        self.slots, self.nodes, self.asc_nodes = int(encaixes), int(nos), int(nos_ascendencia)
        self.min_gain, self.budget = float(min_ganho), float(tempo)
        self.progress = progress or (lambda info: None)
        self.eco = eco
        self.idx = bs.index(eco)
        self.pick = {"k": None}
        self.core = bs.core_item(self.idx, self.skill)
        self.cond = cond_table(self.idx)
        self.cond_by_key: dict[str, list] = {}
        for row in self.cond.values():
            if self.wanted(row) and cond_key(row):
                self.cond_by_key.setdefault(cond_key(row), []).append(row)
        # condições que o autor declara verdadeiras na build dele (low life, full life, killed recently...)
        self.declared = [n for n in dict.fromkeys(condicoes or ()) if n in self.cond]
        declared_cfg = {k: v for n in self.declared for k, v in cond_vars(self.cond[n]).items()}
        # config honesta: só o que a skill do núcleo gera, mais o que o autor declarou
        metas, rest_cfg = bs.core_setup(state, self.idx)
        self.base_config = {**bs.produced_config(self.core), **rest_cfg, **declared_cfg}
        self.pair_dead: set = set()
        self._compat_cache: dict = {}
        self.potential: list = []
        self.run = bs.flow_runner(lab, self.skill, cls, level, weapon, hyp_mods, self.pick, base_config=self.base_config,
                                  metas=metas, ascendancy=self.ascendancy)
        self.pool: dict[str, dict] = {}
        self.keywords = {bs.plain(k["nome"]): k["nome"] for k in state["keywords"]}
        self.res: dict[str, str] = {}  # foco recursos: recursos do fluxo, {conceito: rótulo}
        self.discarded = {v.get("registro") or bs.plain(v["nome"]) for v in state["vetores"] if v["estado"] in bs.OUT_OF_METER}
        self.phase = "principal"
        self.solo: dict[str, float] = {}
        self.start: list = []
        self.first_value = 0.0
        self.runs = 0
        self.t0 = time.time()

    # ---------- candidatos ----------
    def _piece(self, item: dict) -> dict | None:
        """A peça que o PoB lê (com a config do que ela gera), ou None quando o item não entra na montagem."""
        piece = self._piece_body(item)
        cfg = bs.produced_config(item) if piece else {}
        return {**piece, "config": cfg} if cfg else piece

    def _piece_body(self, item: dict) -> dict | None:
        rare = item.get("degrau") == 4 or "lineage" in (item.get("tags") or [])
        if item["tipo"] == "SUPPORT":
            return {"id": item["id"], "nome": item["nome"]} if (self.trilha == "desbalanceada" or not rare) else None
        if item["tipo"] == "UNIQUE":
            if self.trilha != "desbalanceada":
                return None  # unique é degrau 4: só na desbalanceada
            equip = bs._unique_item(item["nome"])
            return {"id": item["id"], "nome": item["nome"], **equip} if equip else None
        if item["tipo"] == "ASCENDANCY_NODE":
            asc = item.get("ascendencia") or ""
            if not asc or "DNT" in asc or not item["nome"] or not item["textos"]:
                return None
            if self.ascendancy and asc != self.ascendancy:
                return None  # o personagem tem uma ascendência só: a escolhida pelo autor
            return {"id": item["id"], "nome": item["nome"], "linhas": list(item["textos"]), "lidas": list(item["textos"]),
                    "asc": asc}
        if item["tipo"] in NODE_KINDS and item["textos"] and self.foco == "completo":
            return {"id": item["id"], "nome": item["nome"], "linhas": list(item["textos"]), "lidas": list(item["textos"])}
        return None

    def _add(self, item: dict, keyword: str, via: str | None, line: str = "") -> bool:
        if item["id"] in self.discarded or bs.plain(item["nome"]) in self.discarded or item["nome"] == self.skill:
            return False
        c = self.pool.get(item["id"])
        if c:
            if not c.get("nao_medivel"):
                c["parado"] = False  # keyword nova ligada a ele: volta a ser testado
            if via and via != c["nome"] and not c.get("escolhida"):
                c["via"] = c["via"] or via
            return False
        piece = self._piece(item)
        if not piece:
            return False
        if keyword in (RECOMMENDED_KW, FAMILY_KW):
            keyword = next((kw for kw in self.keywords.values() if item["id"] in self.idx.by_concept.get(bs._concept(kw), ())), keyword)
        self.pool[item["id"]] = {"id": item["id"], "nome": item["nome"], "tipo": item["tipo"], "keyword": keyword, "via": via,
                                 "linha": _texto(item) or line,
                                 "nota": line if not _texto(item) or line.startswith(("o jogo", "unique de")) else "",
                                 "peca": piece, "medidas": [], "parado": False, "item": item,
                                 "conferida": "lidas" not in piece, "precisa": self.needs(item)}
        return True

    # ---------- condições do jogo ----------
    def wanted(self, row: dict) -> bool:
        """Condição de estado (do personagem ou do inimigo) com opção no PoB; equipamento e técnica ficam fora."""
        return (row["ator"] == "enemy" or row.get("classe") == "estado") and bool(cond_vars(row))

    def needs(self, item: dict) -> list:
        """Condições do PoB que o texto da peça pede ("against Ignited enemies", "while on Low Life")."""
        rows = [self.cond.get(n) for n in item.get("condicoes") or []]
        return [r for r in rows if r and self.wanted(r)]

    def flow_cfg(self, chosen: list) -> dict:
        cfg = dict(self.base_config)
        for x in chosen:
            cfg.update(x.get("config") or {})
        return cfg

    def unmet(self, c: dict, cfg: dict) -> list:
        return [r for r in c.get("precisa") or [] if not all(cfg.get(k) for k in cond_vars(r))]

    def producers(self, row: dict, via: str) -> list:
        """Peças que geram o recurso da condição e, medidas, ligam a opção dela no PoB (entram no pool)."""
        key, want, out = cond_key(row), cond_vars(row), []
        for iid in self.idx.by_concept.get(key, ()) if key else ():
            item = self.idx.items[iid]
            link = resource_links(item).get(key)
            if not link or "PRODUCES" not in link[1]:
                continue
            gen = [m.get("texto") or "" for m in item.get("mapa") or [] if m.get("conceito") == key and m["verbo"] == "PRODUCES"]
            if row["ator"] == "enemy" and gen and all(_ON_YOU.search(t) for t in gen):
                continue  # "Ignite applied to you": o ailment é em você, não no inimigo
            if item["tipo"] == "SUPPORT":
                if iid not in self._compat_cache:
                    self._compat_cache.update(self._compat([item]) or {iid: None})
                if self._compat_cache.get(iid) == "incompatible":
                    continue
            self._add(item, row["recurso"], via, f"gera {row['recurso']}")
            p = self.pool.get(iid)
            if p and all((p["peca"].get("config") or {}).get(k) for k in want):
                out.append(p)
        # quem já rendeu sozinho antes; supports antes de nós e itens
        out.sort(key=lambda p: (-(p["medidas"][-1]["ganho"] if p["medidas"] else 0), p["tipo"] != "SUPPORT", p["nome"]))
        return out

    def pairs(self, chosen: list, cfg: dict, taken: set) -> list:
        """(peça que pede, gerador, condição) para medir juntos: sozinha a peça não liga a condição e o gerador
        sozinho não tem quem a leia, então a busca gulosa nunca escolheria nenhum dos dois."""
        out = []
        for c in list(self.pool.values()):
            if c["id"] in taken or c.get("nao_medivel") or not self.in_phase(c) or not self.fits(c, chosen):
                continue
            for row in self.unmet(c, cfg):
                if not cond_key(row):
                    continue
                prods = [p for p in self.producers(row, c["nome"]) if p["id"] not in taken and p["id"] != c["id"]
                         and (c["id"], p["id"]) not in self.pair_dead and not p.get("nao_medivel")]
                for p in prods[:PAIR_PRODUCERS]:
                    if self.fits(p, chosen) and self.fits(c, chosen + [p["peca"]]):
                        out.append((c, p, row))
        return out

    def measure_potential(self, chosen: list, taken: set):
        """Peças que pedem uma condição que nada no fluxo gera: o ganho com a condição ligada à mão. Fica fora do
        fluxo; é o que valeria se a condição for verdadeira na sua build (ou se uma peça fora dos dados a gerar)."""
        cfg, base, seen = self.flow_cfg(chosen), None, set()
        cands = [c for c in self.pool.values() if c["id"] not in taken and self.unmet(c, cfg) and self.fits(c, chosen)]
        self._check_lines(cands)
        for c in cands:
            if len(seen) >= POTENTIAL_MAX or time.time() - self.t0 > self.budget + POTENTIAL_EXTRA:
                break
            if c.get("nao_medivel"):
                continue
            forced = {k: v for r in self.unmet(c, cfg) for k, v in cond_vars(r).items()}
            try:
                base = base if base is not None else self.value(self.measure(chosen))
                gain = _pct(self.value(self.measure(chosen + [{**c["peca"], "config": {**(c["peca"].get("config") or {}),
                                                                                       **forced}}])), base)
            except Exception:  # noqa: BLE001 - peça que o PoB recusa fica sem potencial
                continue
            seen.add(c["id"])
            if gain > 0:
                self.potential.append({"nome": c["nome"], "tipo": c["tipo"], "ganho": gain, "texto": c["linha"],
                                       "condicoes": [r["nome"] for r in self.unmet(c, cfg)]})

    def conditions_report(self, picked: list, chosen: list) -> list:
        """Por condição pedida no fluxo ou no pool: quem pede, quem gera e se está ligada na medição."""
        cfg, rows = self.flow_cfg(chosen), {}
        who = ([(f"{self.skill} (núcleo)", self.needs(self.core))] if self.core else []) + \
              [(c["nome"], c.get("precisa") or []) for c in picked]
        for name, needs in who:
            for r in needs:
                rows.setdefault(r["nome"], {"condicao": r["nome"], "ator": r.get("ator_label") or r["ator"],
                                            "pedem": [], "potencial": []})["pedem"].append(name)
        for p in self.potential:
            for n in p["condicoes"]:
                row = rows.setdefault(n, {"condicao": n, "ator": (self.cond[n].get("ator_label") or self.cond[n]["ator"]),
                                          "pedem": [], "potencial": []})
                row["potencial"].append({"nome": p["nome"], "ganho": p["ganho"]})
        out = []
        for n, row in rows.items():
            r = self.cond[n]
            on = all(cfg.get(k) for k in cond_vars(r))
            gens = ([f"{self.skill} (o hit)"] if all((getattr(self, "hit_cfg", None) or {}).get(k) for k in cond_vars(r))
                    else []) + [p["nome"] for p in picked if all((p["peca"].get("config") or {}).get(k) for k in cond_vars(r))]
            row["estado"] = ("declarada pelo autor" if n in self.declared else "ligada: gerada no fluxo" if on
                             else "sem gerador no fluxo")
            row["geradores"] = gens
            if not on and n not in self.declared:
                row["conectores"] = [f"{x['nome']} ({x['tipo'].lower().replace('_', ' ')})"
                                     for x in self.producers(r, row["pedem"][0] if row["pedem"] else "")][:CONNECTORS]
                if not cond_key(r):
                    row["nota"] = "estado de jogo: nenhuma peça dos dados gera; declare se for verdade na sua build"
            out.append(row)
        rank = {"ligada: gerada no fluxo": 0, "declarada pelo autor": 1, "sem gerador no fluxo": 2}
        out.sort(key=lambda x: (rank[x["estado"]], -max([p["ganho"] for p in x["potencial"]] or [0]), x["condicao"]))
        return out

    def add_keyword(self, kw: str, via: str | None = None) -> int:
        """Foco completo: as opções do explorador para a keyword, por grupo."""
        n = 0
        for group, cap in CAPS.items():
            try:
                out = bs.options(keyword=kw, grupo=group, skill=self.skill, limit=60, eco=self.eco)
            except ValueError:
                continue
            generic = out["total"] > GENERIC_TOTAL
            taken = 0
            for o in out["opcoes"]:
                if taken >= cap:
                    break
                if o.get("compat") == "incompatible" or (generic and (o.get("forca") is None or o["forca"] > STRONG)):
                    continue
                item = self.idx.items.get(o["id"])
                if item and self._add(item, kw, via, o.get("texto") or ""):
                    taken += 1
            n += taken
        return n

    def add_resource(self, key: str, label: str, via: str | None = None, need: str | None = None) -> int:
        """Foco recursos: o recurso entra no fluxo e as peças que o tocam (gera, lê, gasta, escala) viram candidatas.
        need="geradores" põe primeiro quem gera (o fluxo usa o recurso sem gerador); need="usuarios", quem o usa."""
        if not key or key in self.res:
            return 0
        self.res[key] = label
        self.keywords.setdefault(bs.plain(label), label)
        rows = []
        for iid in self.idx.by_concept.get(key, ()):
            item = self.idx.items[iid]
            group = "ASCENDENCIA" if item["tipo"] == "ASCENDANCY_NODE" else item["grupo"]
            link = resource_links(item).get(key)
            if group in RES_CAPS and link:
                first = (need == "geradores" and "PRODUCES" in link[1]) or (need == "usuarios" and bool(link[1] & USE_VERBS))
                rows.append((group, (0 if first else 1, min(VERB_RANK[v] for v in link[1])), item))
        compat = self._compat([r[2] for r in rows if r[2]["tipo"] == "SUPPORT"])
        rows.sort(key=lambda r: (r[1], r[2]["nome"].casefold()))
        taken: dict[str, int] = {}
        for group, _rank, item in rows:
            if taken.get(group, 0) >= RES_CAPS[group] or compat.get(item["id"]) == "incompatible":
                continue
            line = next((m["texto"] for m in item.get("mapa") or [] if m.get("conceito") == key and m.get("texto")), "")
            if self._add(item, label, via, line):
                taken[group] = taken.get(group, 0) + 1
        # quem pede a condição que este recurso liga ("against Ignited enemies" para ignite)
        for row in self.cond_by_key.get(key, ()):
            items = [self.idx.items[i] for i in sorted(row["ids"]) if i in self.idx.items]
            compat = self._compat([i for i in items if i["tipo"] == "SUPPORT"])
            for item in items:
                if compat.get(item["id"]) == "incompatible":
                    continue  # "Supports Attacks" numa spell: o support nem encaixa
                group = "ASCENDENCIA" if item["tipo"] == "ASCENDANCY_NODE" else item["grupo"]
                if group in RES_CAPS and taken.get(group, 0) < RES_CAPS[group] * 2 \
                        and self._add(item, label, via, f"pede {row['nome']}"):
                    taken[group] = taken.get(group, 0) + 1
        return sum(taken.values())

    def open_needs(self, item: dict | None, via: str | None = None) -> list:
        """As condições que a peça pede entram no fluxo como recurso: os geradores viram candidatos."""
        new = []
        for row in self.needs(item or {}):
            key = cond_key(row)
            if key and key not in self.res:
                self.add_resource(key, row["recurso"], via=via, need="geradores")
                new.append(row["recurso"].lower())
        return new

    def _compat(self, supports: list) -> dict:
        if not supports:
            return {}
        try:
            found = self.idx.catalog.exact_name(self.skill, {"SKILL", "META"})
            if not found:
                return {}
            ents = bs._entities([found[0]["id"]] + [s["id"] for s in supports])
            return {s["id"]: bs.support_compat(ents.get(found[0]["id"]), ents.get(s["id"])) for s in supports}
        except Exception:
            return {}

    def seed(self):
        self.open_needs(self.core)  # condições que o texto da skill pede: os geradores entram na busca
        # o ailment que o hit aplica pelo tipo de dano (fogo -> ignite): quem o lê, gasta ou pede entra na busca. A
        # condição do inimigo só liga com um gerador escrito no texto (config honesta), por isso vira par.
        from src.lab import hit_spread
        for ail, why in hit_spread._ailments_of(self.core or {}).items():
            key = bs._concept(ail)
            if key and "chance" not in why and key in self.cond_by_key:
                self.add_resource(key, ail, need="usuarios")
        if self.foco == "recursos":
            for key, (label, verbs) in resource_links(self.core or {}).items():
                self.add_resource(key, label, need="usuarios" if "PRODUCES" in verbs else "geradores")
            return
        for kw in list(self.keywords.values()):
            self.add_keyword(kw)
        if self.trilha == "desbalanceada":
            # os uniques da arma da skill: a arma decide o hit, e um unique de arma pode ligar o motor (Splinter of Lorrata)
            from src.lab import data
            bases = data.all_bases()
            names = {u["name"] for u in data.load_uniques()
                     if (bases.get(u["base"]) or {}).get("file", "").rsplit(".", 1)[0] == self.family.casefold()}
            for item in self.idx.items.values():
                if item["tipo"] == "UNIQUE" and item["nome"] in names:
                    self._add(item, FAMILY_KW, None, f"unique de {self.family}")
        self._seed_recommended()

    def _seed_recommended(self):
        try:
            recs = bs.skill_sheet(self.skill, eco=self.eco).get("supports_recomendados") or []
        except Exception:
            recs = []
        by_name = {it["nome"]: it for it in self.idx.items.values() if it["tipo"] == "SUPPORT"}
        for r in recs:
            if r.get("nome") in by_name:
                self._add(by_name[r["nome"]], RECOMMENDED_KW, None, "o jogo recomenda para esta skill")

    def _check_lines(self, cands: list):
        """Linhas de mod que o PoB não lê ficam fora; peça sem nenhuma linha lida vira conector a testar à mão."""
        todo = [c for c in cands if not c["conferida"]]
        if not todo:
            return
        try:
            from src.lab import hypothesis
            unread = set(hypothesis.check_mods(self.lab, [l for c in todo for l in c["peca"]["linhas"]]))
        except Exception:
            unread = set()  # sem o parser (teste, motor antigo): mede tudo
        for c in todo:
            c["conferida"] = True
            p = c["peca"]
            p["lidas"] = [l for l in p["linhas"] if l not in unread]
            p["nao_lidas"] = [l for l in p["linhas"] if l in unread]
            if not p["lidas"] and p.get("config"):
                c["so_config"] = True  # o texto o PoB não lê, mas o que ele gera liga a condição: mede por ela
            elif not p["lidas"]:
                c["nao_medivel"] = c["parado"] = True

    # ---------- regras de encaixe ----------
    def _families(self, name: str) -> frozenset:
        from src.lab import data
        return (data._gems_by_name().get(name.casefold()) or {}).get("families") or frozenset()

    def _is_tree(self, c: dict) -> bool:
        return c["tipo"] in NODE_KINDS

    def in_phase(self, c: dict) -> bool:
        if self.phase == "arvore":
            return self._is_tree(c)
        return not self._is_tree(c) or bool(c["via"])  # nó ligado a uma keyword aberta por outra peça é interação

    def fits(self, c: dict, chosen: list) -> bool:
        p = c["peca"]
        if p.get("slot"):
            return not any(x.get("slot") == p["slot"] for x in chosen)
        if p.get("asc"):
            ascs = [x for x in chosen if x.get("asc")]
            return len(ascs) < self.asc_nodes and all(x["asc"] == p["asc"] for x in ascs)  # uma ascendência por personagem
        if "lidas" in p:
            return sum("lidas" in x and not x.get("asc") for x in chosen) < self.nodes
        sups = [x for x in chosen if not x.get("slot") and "lidas" not in x]
        if len(sups) >= self.slots:
            return False
        fam = self._families(c["nome"])
        return not (fam and any(fam & self._families(x["nome"]) for x in sups))  # duas da mesma família não cabem

    # ---------- medir ----------
    def value(self, row: dict) -> float:
        return round(row.get(self.metric) or 0, 1)

    def measure(self, pieces) -> dict:
        self.runs += 1
        return self.run(pieces)

    def solo_gain(self, c: dict) -> float:
        """Ganho da peça sozinha sobre o começo (a skill com o que já estava no fluxo), medido uma vez."""
        if c["id"] not in self.solo:
            self.solo[c["id"]] = _pct(self.value(self.measure(self.start + [c["peca"]])), self.first_value)
        return self.solo[c["id"]]

    def go(self) -> dict:
        start = bs.meter_plan(self.state, self.idx)
        chosen = start["supports"] + start["itens"] + start["mods"]
        self.start = list(chosen)
        self.seed()
        # o ailment que o hit da skill já aplica (o PoB mostra dano dele): o inimigo conta como em ignite/bleed/poison
        self.hit_cfg = {k: v for k, v in bs.hit_ailment_config(self.core, self.measure([])).items()
                        if k not in self.base_config}
        self.base_config.update(self.hit_cfg)  # o mesmo dict que o flow_runner lê
        base = self.measure(chosen)
        self.metric ="CombinedAvg" if not (base.get("Speed") or 0) else "CombinedDPS"
        if not base.get(self.metric):
            self.metric = "CombinedAvg" if base.get("CombinedAvg") else "AverageDamage"
        self.first_value = first_value = self.value(base)
        cur = base
        rounds, stops, picked, opened = [], [], [], {}
        phases = ["principal"] + (["arvore"] if self.foco == "completo" and self.nodes > 0 else [])
        r = 0
        for phase in phases:
            self.phase = phase
            if phase == "arvore":
                for c in self.pool.values():
                    if self._is_tree(c) and not c.get("nao_medivel"):
                        c["parado"] = False
            stop = ""
            while True:
                taken_ids = {x["id"] for x in chosen}
                cands = [c for c in self.pool.values() if not c["parado"] and c["id"] not in taken_ids
                         and self.in_phase(c) and self.fits(c, chosen)]
                self._check_lines(cands)
                cands = [c for c in cands if not c.get("nao_medivel")]
                if not cands and not self.pairs(chosen, self.flow_cfg(chosen), taken_ids):
                    parked = any(c["parado"] and not c.get("nao_medivel") and self.in_phase(c) for c in self.pool.values())
                    stop = ("as opções que sobraram não mudaram nada no PoB ou não cabem mais (encaixes cheios)" if parked
                            else "acabaram os encaixes ou os candidatos")
                    break
                r += 1
                cur_v, results = self.value(cur), []
                fresh = len(chosen) == len(self.start)
                for i, c in enumerate(cands):
                    if time.time() - self.t0 > self.budget:
                        break
                    self.progress({"rodada": r, "fase": phase, "testando": i + 1, "de": len(cands), "peca": c["nome"],
                                   "medicoes": self.runs, "fluxo": cur_v, "escolhidas": [x["nome"] for x in picked]})
                    try:
                        row = self.measure(chosen + [c["peca"]])
                    except Exception as e:  # peça que o PoB recusa (nome que não acha, item quebrado): fica fora
                        c["parado"], c["erro"] = True, str(e)[:160]
                        continue
                    gain, fx = _pct(self.value(row), cur_v), bs._side(cur, row, self.metric)
                    if fresh:
                        self.solo.setdefault(c["id"], gain)
                    c["medidas"].append({"rodada": r, "ganho": gain})
                    if gain == 0 and not fx:
                        c["parado"] = True  # sem efeito agora; volta se uma keyword nova ligar nele
                    elif gain < 0 and len(c["medidas"]) >= 2 and c["medidas"][-2]["ganho"] < 0:
                        c["parado"] = True  # piora o fluxo duas rodadas seguidas: para de gastar medição nele
                    results.append([gain, c, fx, row, None, None])
                # pares: a peça que pede uma condição medida junto com quem a gera
                cfg_now = self.flow_cfg(chosen)
                for c, p, cond in self.pairs(chosen, cfg_now, taken_ids)[:PAIRS_PER_ROUND]:
                    if time.time() - self.t0 > self.budget:
                        break
                    self._check_lines([c, p])
                    if c.get("nao_medivel") or p.get("nao_medivel"):
                        continue
                    self.progress({"rodada": r, "fase": phase, "testando": len(results), "de": len(cands),
                                   "peca": f"{c['nome']} + {p['nome']}", "medicoes": self.runs, "fluxo": cur_v,
                                   "escolhidas": [x["nome"] for x in picked]})
                    try:
                        row = self.measure(chosen + [p["peca"], c["peca"]])
                    except Exception:  # noqa: BLE001 - par que o PoB recusa fica fora
                        self.pair_dead.add((c["id"], p["id"]))
                        continue
                    gain = _pct(self.value(row), cur_v)
                    if gain <= 0:
                        self.pair_dead.add((c["id"], p["id"]))
                        continue
                    results.append([gain, c, bs._side(cur, row, self.metric), row, None, (p, cond)])
                timed_out = time.time() - self.t0 > self.budget
                if not results:
                    stop = "acabou o tempo" if timed_out else "nenhum candidato mediu"
                    break
                # sinergia: o que a peça ganha a mais por causa das já escolhidas pesa de novo na escolha
                # par: ocupa dois lugares, então conta o ganho por lugar (média geométrica) duas vezes; a sinergia
                # já está nele (sozinha a peça que pede a condição não somava nada)
                for x in results:
                    if x[0] >= self.min_gain:
                        x[4] = (2 * ((1 + x[0] / 100) ** 0.5 - 1) * 100 if x[5]
                                else x[0] + max(0.0, x[0] - self.solo_gain(x[1])))
                ok = sorted([x for x in results if x[4] is not None], key=lambda x: -x[4])
                results.sort(key=lambda x: -x[0])
                label = lambda x: x[1]["nome"] + (f" + {x[5][0]['nome']}" if x[5] else "")
                top = [{"nome": label(x), "ganho": x[0]} for x in results[:5]]
                worst = [{"nome": label(x), "ganho": x[0], "efeitos": x[2]} for x in results[-3:] if x[0] < 0]
                if not ok:
                    best = results[0]
                    stop = (f"nenhuma peça somava {self.min_gain:g}% ou mais (a melhor, {label(best)}, somava "
                            f"{best[0]:+.1f}%)" + ("; o tempo também acabou" if timed_out else ""))
                    rounds.append({"rodada": r, "fase": phase, "escolhido": None, "testados": len(results), "top": top,
                                   "piores": worst})
                    break
                gain, c, fx, row, score, pair = ok[0]
                solo = self.solo_gain(c)
                cfg_before = self.flow_cfg(chosen)
                partner, cond = pair or (None, None)
                for x in ([partner] if partner else []) + [c]:
                    chosen.append(x["peca"])
                    picked.append(x)
                    x["escolhida"] = True
                new_kws = self._opens(c, cur, row)
                if partner:
                    new_kws = list(dict.fromkeys(self._opens(partner, cur, row) + new_kws))
                    opened[partner["id"]] = new_kws
                new_kws = list(dict.fromkeys(new_kws + self.open_needs(c["item"], c["nome"])))
                opened[c["id"]] = new_kws
                # condição que acabou de ligar: quem a pedia e tinha parado volta a ser testado
                cfg_after = self.flow_cfg(chosen)
                turned = {k for k, v in cfg_after.items() if v and not cfg_before.get(k)}
                for x in self.pool.values():
                    if x["parado"] and not x.get("nao_medivel") and any(set(cond_vars(rr)) & turned for rr in x.get("precisa") or []):
                        x["parado"] = False
                g1 = c["medidas"][0]["ganho"] if c["medidas"] else None
                liga = sorted({k for x in ([partner] if partner else []) + [c] for k in (x["peca"].get("config") or {})})
                rounds.append({"rodada": r, "fase": phase, "escolhido": c["nome"], "id": c["id"], "tipo": c["tipo"],
                               **({"par": partner["nome"], "par_id": partner["id"], "par_tipo": partner["tipo"],
                                   "par_como": self._how(partner), "par_linha": partner["linha"],
                                   "condicao": cond["nome"]} if partner else {}),
                               "como": self._how(c), "keyword": c["keyword"], "via": c["via"], "de": cur_v,
                               "para": self.value(row), "ganho": gain, "sozinho": solo, "sinergia": synergy(gain, solo),
                               "nota_escolha": round(score, 1),
                               "ganho_na_1a": g1 if c["medidas"] and c["medidas"][0]["rodada"] < r else None, "efeitos": fx,
                               "abriu": new_kws,
                               "linha": c["linha"], "nota": c["nota"], "testados": len(results), "top": top, "piores": worst,
                               **({"ascendencia": c["peca"]["asc"]} if c["peca"].get("asc") else {}),
                               **({"liga": liga} if liga else {}),
                               **({"so_config": True} if c.get("so_config") else {}),
                               **({"nao_lidas": c["peca"]["nao_lidas"]} if c["peca"].get("nao_lidas") else {})})
                for x in ([partner] if partner else []) + [c]:
                    x["_rodada"] = rounds[-1]
                cur = row
                if timed_out:
                    stop = "acabou o tempo"
                    break
            stops.append(stop if phase == "principal" else f"árvore: {stop}")
            if stop.startswith("acabou o tempo"):
                break
        self.measure_potential(chosen, {x["id"] for x in chosen})
        report = {"data": date.today().isoformat(), "skill": self.skill, "nivel": self.level, "familia": self.family,
                  "trilha": self.trilha, "foco": self.foco,
                  "metrica": self.metric, "inicio": first_value, "fim": self.value(cur),
                  "ganho_pct": _pct(self.value(cur), first_value), "rodadas": rounds, "parou": "; ".join(stops),
                  "candidatos": len(self.pool), "medicoes": self.runs, "segundos": round(time.time() - self.t0),
                  "sem_efeito": sorted(c["nome"] for c in self.pool.values() if c["medidas"] and all(
                      m["ganho"] == 0 for m in c["medidas"]) and c["parado"])[:40],
                  "recursos": self.ledger(picked), "nao_medidos": self.unmeasured(),
                  "ascendencia": next((c["peca"]["asc"] for c in picked if c["peca"].get("asc")), None),
                  "parametros": {"foco": self.foco, "trilha": self.trilha, "encaixes": self.slots, "nos": self.nodes,
                                 "nos_ascendencia": self.asc_nodes, "min_ganho": self.min_gain, "tempo": self.budget},
                  "condicoes": self._conditions(), "condicoes_jogo": self.conditions_report(picked, chosen),
                  "condicoes_declaradas": self.declared}
        report["historia"] = self.story(report)
        return {"relatorio": report, "ops": self.ops(rounds, picked, opened, report)}

    def _conditions(self) -> str:
        if self.foco == "recursos":
            what = ("foco recursos: só peças que tocam um recurso do fluxo (supports, nós de ascendência"
                    + (", uniques e lineage" if self.trilha == "desbalanceada" else "")
                    + "); sem árvore, defesa nem dano genérico; ")
        elif self.trilha == "starter":
            what = "foco completo, trilha starter: supports (sem lineage), ascendência e notáveis/keystones (a árvore por último); "
        else:
            what = "foco completo, trilha desbalanceada: com uniques e lineage (um unique pode ganhar por stat bruto); "
        return (what + "escolha pelo ganho no fluxo mais a sinergia (o que a peça ganha a mais por causa das escolhidas); "
                f"PoB, {self.cls} L{self.level}, arma branca {self.weapon or 'nenhuma'} (um unique de arma toma o lugar dela), "
                "supports L1, sem árvore nem gear; nós como linhas de mod soltas, sem caminho na árvore e sem trocar a classe; "
                "inimigo normal do nível; condição do inimigo ou carga ligada só quando a skill ou uma peça medida gera o "
                "recurso (config honesta); peça que pede uma condição sem gerador no fluxo é medida em par com quem a gera"
                + (f"; condições declaradas pelo autor: {', '.join(self.declared)}" if self.declared else "")
                + (f"; o hit da skill já aplica o ailment no PoB, então liga {', '.join(sorted(self.hit_cfg))}"
                   if getattr(self, "hit_cfg", None) else "")
                + (f"; a skill liga {', '.join(sorted(self.base_config))}" if self.base_config else ""))

    def _how(self, c: dict) -> str:
        p = c["peca"]
        return (f"equipado ({p['slot']})" if p.get("slot") else f"ascendência {p['asc']}" if p.get("asc")
                else "linhas de mod" if "lidas" in p else "support")

    def _opens(self, c: dict, before: dict, after: dict) -> list:
        """Recursos novos que a peça liga ao fluxo. Foco recursos: o que ela gera (entram os que leem e gastam) e o que
        ela lê sem gerador no fluxo (entram os que geram). Foco completo: o que ela produz pelo mapa e pela semântica."""
        confirmed = [kw for stat, kw in SIDE_KEYWORDS.items() if not (before.get(stat) or 0) and (after.get(stat) or 0) > 0]
        if self.foco == "recursos":
            links = sorted((min(VERB_RANK[v] for v in verbs), key, label, "PRODUCES" in verbs)
                           for key, (label, verbs) in resource_links(c["item"]).items() if key not in self.res)
            if len(links) > MAX_TEXT_OPENS * 2:
                links = links[:MAX_TEXT_OPENS]
            new = []
            for _rank, key, label, gen in links:
                self.add_resource(key, label, via=c["nome"], need="usuarios" if gen else "geradores")
                new.append(label.lower())
            for kw in confirmed:
                key = bs._concept(kw)
                if key and key not in self.res:
                    self.add_resource(key, kw, via=c["nome"])
                    new.append(kw)
            return list(dict.fromkeys(new))
        item, text = c["item"], []
        for m in item.get("mapa") or []:
            if m["verbo"] in OPEN_VERBS:
                text.append(m["recurso"])
        for rel in item.get("relacoes") or []:
            if rel["rel"] in OPEN_VERBS:
                text.append(rel["label"])
        text = [t for t in dict.fromkeys(text) if not _quiet(t)]
        out = (text if len(text) <= MAX_TEXT_OPENS else []) + confirmed
        seen, new = set(), []
        for kw in out:
            k = bs.plain(kw)
            if k and k not in self.keywords and k not in seen:
                seen.add(k)
                new.append(kw.lower())
        for kw in new:
            self.keywords[bs.plain(kw)] = kw
            self.add_keyword(kw, via=c["nome"])
        return new

    # ---------- livro de recursos ----------
    def ledger(self, picked: list) -> list:
        """Por recurso: quem gera, lê, gasta, escala... entre o núcleo e as peças escolhidas, e se a economia fecha."""
        rows: dict[str, dict] = {}

        def put(item, who):
            for key, (label, verbs) in resource_links(item).items():
                row = rows.setdefault(key, {"recurso": label, "conceito": key, "papeis": {}})
                for v in sorted(verbs, key=VERB_RANK.get):
                    names = row["papeis"].setdefault(ROLE[v], [])
                    if who not in names:
                        names.append(who)

        if self.core:
            put(self.core, f"{self.skill} (núcleo)")
        for c in picked:
            put(c["item"], c["nome"])
        out = []
        for row in rows.values():
            roles = row["papeis"]
            gen, use = "gera" in roles, any(k in roles for k in USE_ROLES)
            row["estado"] = ("fecha: gera e usa" if gen and use else "usado sem gerador no fluxo" if use
                             else "gerado sem quem use" if gen else "só escala ou limita")
            row["pecas"] = len({n for names in roles.values() for n in names})
            if use and not gen:
                row["conectores"] = self._producers(row["conceito"])
            out.append(row)
        rank = {"fecha: gera e usa": 0, "usado sem gerador no fluxo": 1, "gerado sem quem use": 2, "só escala ou limita": 3}
        out.sort(key=lambda x: (rank[x["estado"]], -x["pecas"], x["recurso"]))
        return out

    def _producers(self, key: str) -> list:
        """Skills, supports e nós de ascendência que geram o recurso: conectores para testar à mão."""
        out = []
        for iid in self.idx.by_concept.get(key, ()):
            item = self.idx.items[iid]
            link = resource_links(item).get(key)
            if link and "PRODUCES" in link[1] and item["grupo"] in ("SKILL", "SUPPORT", "ASCENDENCIA") and item["nome"] != self.skill:
                out.append(f"{item['nome']} ({item['tipo'].lower().replace('_', ' ')})")
        return sorted(out)[:CONNECTORS]

    def unmeasured(self) -> list:
        """Peças ligadas a recursos do fluxo cujo texto o PoB não lê: conectores a testar à mão ou no jogo."""
        out = []
        for c in self.pool.values():
            if c.get("nao_medivel"):
                out.append({"nome": c["nome"], "tipo": c["tipo"], "recurso": c["keyword"], "texto": c["linha"],
                            **({"ascendencia": c["peca"]["asc"]} if c["peca"].get("asc") else {})})
        return out[:12]

    # ---------- explicar ----------
    def _synergy_line(self, r: dict) -> str:
        solo, gain = r.get("sozinho"), r["ganho"]
        if solo is None or r["de"] == self.first_value:
            return ""
        if solo < 1:
            return f" Sozinha não somava nada ({_sgn(solo)}): só vale com as peças anteriores (interação)."
        ratio = r.get("sinergia") or 0
        if ratio >= SYNERGY_UP:
            return f" Sozinha somava {_sgn(solo)}; no fluxo soma {_sgn(gain)} (×{_num(ratio)}): as peças se multiplicam."
        if ratio <= SYNERGY_DOWN:
            return (f" Sozinha somava {_sgn(solo)}; no fluxo só {_sgn(gain)}: divide a mesma soma de \"increased\" "
                    "com peças anteriores.")
        return f" Sozinha somava {_sgn(solo)}: rende quase o mesmo no fluxo (soma independente, sem interação)."

    def story(self, rep: dict) -> list:
        num = _num
        name = {"CombinedAvg": "dano por uso", "CombinedDPS": "DPS"}.get(rep["metrica"], "dano por hit")
        out = [f"{rep['skill']} sozinha (com o que já estava no fluxo): {num(rep['inicio'])} de {name}."]
        if rep["foco"] == "recursos":
            core = f"{rep['skill']} (núcleo)"
            res = ", ".join(sorted({r["recurso"] for r in rep["recursos"]
                                    if core in [n for names in r["papeis"].values() for n in names]}))
            out.append(f"Foco recursos: a skill toca {res or 'nenhum recurso do mapa'}; só entram peças que geram, leem, gastam "
                       "ou escalam um recurso do fluxo. Árvore, defesa e dano genérico vêm depois.")
        tree_said = False
        for r in rep["rodadas"]:
            if not r.get("escolhido"):
                continue
            if r.get("fase") == "arvore" and not tree_said:
                out.append("Fase da árvore (por último): notáveis e keystones por cima das interações.")
                tree_said = True
            note = f", {r['nota']}" if r.get("nota") else ""
            what = "recurso" if rep["foco"] == "recursos" else "keyword"
            s = (f"Rodada {r['rodada']}: {r['escolhido']} ({r['como']}{note}, {what} {r['keyword']}) levou o fluxo de "
                 f"{num(r['de'])} para {num(r['para'])} ({_sgn(r['ganho'])}).")
            if r.get("par"):
                s = (f"Rodada {r['rodada']}: o par {r['escolhido']} + {r['par']} ({what} {r['keyword']}) levou o fluxo de "
                     f"{num(r['de'])} para {num(r['para'])} ({_sgn(r['ganho'])}). {r['par']} gera a condição "
                     f"{r['condicao']}, que {r['escolhido']} pede; sozinhas, nenhuma das duas somava nada.")
            else:
                s += self._synergy_line(r)
            if r.get("via"):
                s += f" Entrou na busca por causa de {r['via']}."
            if r["abriu"]:
                s += f" Liga {', '.join(r['abriu'])} ao fluxo: as peças disso entraram na busca."
            if r.get("liga") and r.get("par"):
                s += (f" A medição liga {', '.join(r['liga'])} no PoB porque o par gera o recurso (config honesta). O PoB "
                      "mede com a condição ligada; se uma das duas peças impede a outra de gerá-la, só o jogo mostra [VERIFY].")
            elif r.get("liga"):
                s += f" Ele gera o recurso, então a medição liga {', '.join(r['liga'])} no PoB (config honesta)."
            if r.get("so_config"):
                s += " O texto dele o PoB não lê: o número vem só dessa condição ligada."
            elif r.get("nao_lidas"):
                s += f" {len(r['nao_lidas'])} linha(s) o PoB não lê e ficaram fora do número."
            if r.get("linha"):
                s += f" Texto: \"{r['linha']}\"."
            out.append(s)
        for row in rep.get("recursos") or []:
            if row["pecas"] < 2 and row["estado"] != "usado sem gerador no fluxo":
                continue
            roles = "; ".join(f"{k}: {', '.join(v)}" for k, v in row["papeis"].items())
            s = f"Recurso {row['recurso']} ({row['estado']}) — {roles}."
            if row.get("conectores"):
                s += f" Quem gera, para testar à mão: {', '.join(row['conectores'])}."
            out.append(s)
        for row in rep.get("condicoes_jogo") or []:
            s = f"Condição {row['condicao']} ({row['estado']})"
            if row["pedem"]:
                s += f": pedem {', '.join(row['pedem'])}"
            if row.get("geradores"):
                s += f"; gera {', '.join(row['geradores'])}"
            if row.get("potencial"):
                s += "; se fosse verdadeira: " + ", ".join(f"{p['nome']} {_sgn(p['ganho'])}" for p in row["potencial"])
            if row.get("conectores"):
                s += f"; quem gera, para testar: {', '.join(row['conectores'])}"
            if row.get("nota"):
                s += f" ({row['nota']})"
            out.append(s + ".")
        if rep.get("nao_medidos"):
            out.append("Ligadas a recursos do fluxo, mas o PoB não lê o texto (testar à mão): "
                       + ", ".join(x["nome"] for x in rep["nao_medidos"][:8]) + ".")
        out.append(f"Parou porque {rep['parou']}. No fim: {num(rep['fim'])} ({_sgn(rep['ganho_pct'])} sobre o começo), "
                   f"{rep['medicoes']} medições em {rep['segundos']} s, {rep['candidatos']} candidatos.")
        return out

    def ops(self, rounds, picked, opened, rep) -> list:
        """Vetores para o quadro: cada escolhido em `funciona`, com a explicação no motivo."""
        out = []
        for c in picked:
            r = c["_rodada"]
            if self.foco == "recursos":
                kw, origin = c["keyword"], (f"via {c['via']}" if c["via"] else "montar sozinho")
            else:
                kw = (opened.get(c["id"]) or [None])[0] or c["keyword"]
                origin = f"via {c['nome']}" if opened.get(c["id"]) else (f"via {c['via']}" if c["via"] else "montar sozinho")
            fx = " · ".join(f"{k} {a} → {b}" for k, (a, b) in (r["efeitos"] or {}).items())
            why = [f"Montar sozinho ({self.foco}), rodada {r['rodada']}: o fluxo foi de {_num(r['de'])} para "
                   f"{_num(r['para'])} ({_sgn(r['ganho'])}, PoB)."]
            if r.get("par"):
                other = r["escolhido"] if c["nome"] == r["par"] else r["par"]
                role = "gera" if c["nome"] == r["par"] else "pede"
                why.append(f"Entrou em par com {other}: esta peça {role} a condição {r['condicao']}; sozinha nenhuma das "
                           "duas liga ou lê a condição, então o PoB mediu as duas juntas.")
            else:
                syn = self._synergy_line(r).strip()
                if syn:
                    why.append(syn)
            if r.get("nota"):
                why.append(r["nota"][0].upper() + r["nota"][1:] + ".")
            if fx:
                why.append(f"Além do número: {fx}.")
            if c["linha"]:
                why.append(f"Texto: {c['linha']}")
            out.append({"op": "vetor", "keyword": kw, "registro": c["id"], "criar_keyword": True, "origem": origin,
                        "estado": "funciona", "motivo": " ".join(why)})
        return out


def run(lab, state: dict, family: str, cls: str, weapon: str | None, level: int, hyp_mods: str = "", **opts) -> dict:
    return Montagem(lab, state, family, cls, weapon, level, hyp_mods, **opts).go()


def apply(eco, nome: str, result: dict) -> dict:
    """Escreve os vetores escolhidos no quadro e guarda o relatório em `montagens` (o último também em `montagem`)."""
    state = bs.load(nome)
    have = {v.get("registro") for v in state["vetores"] if v.get("registro")}
    ops = [o for o in result["ops"] if o["registro"] not in have]
    if ops:
        bs.edit(eco, nome, ops)
    state = bs.load(nome)
    state["montagem"] = result["relatorio"]
    state.setdefault("montagens", []).append({k: result["relatorio"].get(k) for k in
                                              ("data", "nivel", "foco", "inicio", "fim", "ganho_pct", "parou", "medicoes")})
    del state["montagens"][:-20]
    bs.save(state)
    return {"montagem": result["relatorio"], "vetores_novos": len(ops)}
