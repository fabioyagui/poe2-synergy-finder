"""Montar sozinho: o brainstorm feito pelo PoB, uma peça por vez (2026-12-06).

O autor escolhe só a skill. A montagem junta candidatos das keywords do fluxo (explorador do brainstorm), os uniques
da arma da skill e os supports que o jogo recomenda, mede cada um no PoB por cima do fluxo atual (`flow_runner`) e põe
no fluxo o que mais aumenta o número do medidor. Repete com o fluxo novo, porque uma peça muda o valor das outras: os
supports de veneno só valem depois que algo aplica veneno. Quando uma peça produz um recurso novo (a Splinter of
Lorrata produz poison), o recurso vira keyword e as opções dele entram na busca. Para quando nada soma `min_ganho`%,
quando acabam os encaixes ou quando acaba o tempo.

Cada escolha sai explicada: de quanto para quanto o fluxo foi, de que peça ela dependia, o que abriu, o texto que a liga
e os números que a métrica não conta. É uma busca gulosa sobre o que o PoB modela, não um otimizador global, e não
enxerga mecânica que o PoB não modela.
"""
from __future__ import annotations

import time
from datetime import date

from src.lab import brainstorm as bs

CAPS = {"SUPPORT": 8, "ITEM": 5, "ARVORE": 5}  # candidatos por keyword e grupo
GENERIC_TOTAL = 20  # keyword com mais opções que isso num grupo é genérica nele: só ligações fortes (relação, mapa, tag)
STRONG = 1  # força da ligação no explorador: 0 relação semântica ou aresta do mapa, 1 tag; acima, tipo, menção ou texto
NODE_KINDS = {"NOTABLE", "KEYSTONE"}
OPEN_VERBS = {"PRODUCES", "ENABLES", "GENERATES", "CREATES"}
SIDE_KEYWORDS = {"PoisonChance": "poison", "BleedChance": "bleeding", "IgniteDPS": "ignite"}  # 0 -> mais que 0 abre a keyword
FAMILY_KW = "arma da skill"
TRILHAS = ("starter", "desbalanceada")  # starter: supports e nós (degraus 1 e 2); desbalanceada: + uniques e lineage
QUIET_RESOURCES = bs.GENERIC_RESOURCES | {"life", "mana", "energy shield", "spirit", "presence", "attack", "spell"}
MAX_TEXT_OPENS = 3  # peça que "produz" mais recursos que isso pelo texto é genérica: só abre o que o PoB confirmou
RECOMMENDED_KW = "recomendados pelo jogo"


TEXT_MAX = 240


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


class Montagem:
    def __init__(self, lab, state: dict, family: str, cls: str, weapon: str | None, level: int, hyp_mods: str = "",
                 encaixes: int = bs.MAX_SUPPORTS, nos: int = 4, min_ganho: float = 3.0, tempo: float = 300,
                 trilha: str = "starter", progress=None, eco=None):
        if trilha not in TRILHAS:
            raise ValueError(f"trilha: {' ou '.join(TRILHAS)}")
        self.trilha = trilha
        self.lab, self.state, self.family, self.cls, self.weapon, self.level = lab, state, family, cls, weapon, level
        self.skill = (state["nucleo"].get("skills") or [""])[0]
        if not self.skill:
            raise ValueError("o núcleo não tem skill")
        self.slots, self.nodes, self.min_gain, self.budget = int(encaixes), int(nos), float(min_ganho), float(tempo)
        self.progress = progress or (lambda info: None)
        self.eco = eco
        self.idx = bs.index(eco)
        self.pick = {"k": None}
        self.run = bs.flow_runner(lab, self.skill, cls, level, weapon, hyp_mods, self.pick)
        self.pool: dict[str, dict] = {}
        self.keywords = {bs.plain(k["nome"]): k["nome"] for k in state["keywords"]}
        self.discarded = {v.get("registro") or bs.plain(v["nome"]) for v in state["vetores"] if v["estado"] in bs.OUT_OF_METER}
        self.runs = 0
        self.t0 = time.time()

    # ---------- candidatos ----------
    def _piece(self, item: dict) -> dict | None:
        """A peça que o PoB lê, ou None quando o item não entra na montagem."""
        rare = item.get("degrau") == 4 or "lineage" in (item.get("tags") or [])
        if item["tipo"] == "SUPPORT":
            return {"id": item["id"], "nome": item["nome"]} if (self.trilha == "desbalanceada" or not rare) else None
        if item["tipo"] == "UNIQUE":
            if self.trilha != "desbalanceada":
                return None  # unique é degrau 4: só na desbalanceada (e ganha por stat bruto, não por mecânica)
            equip = bs._unique_item(item["nome"])
            return {"id": item["id"], "nome": item["nome"], **equip} if equip else None
        if item["tipo"] in NODE_KINDS and item["textos"]:
            return {"id": item["id"], "nome": item["nome"], "linhas": list(item["textos"]), "lidas": list(item["textos"])}
        return None

    def _add(self, item: dict, keyword: str, via: str | None, line: str = "") -> bool:
        if item["id"] in self.discarded or bs.plain(item["nome"]) in self.discarded or item["nome"] == self.skill:
            return False
        c = self.pool.get(item["id"])
        if c:
            c["parado"] = False  # keyword nova ligada a ele: volta a ser testado
            c["via"] = c["via"] or via
            return False
        piece = self._piece(item)
        if not piece:
            return False
        if keyword in (RECOMMENDED_KW, FAMILY_KW):
            keyword = next((kw for kw in self.keywords.values() if item["id"] in self.idx.by_concept.get(bs._concept(kw), ())), keyword)
        self.pool[item["id"]] = {"id": item["id"], "nome": item["nome"], "tipo": item["tipo"], "keyword": keyword, "via": via,
                                 "linha": _texto(item) or line, "nota": line if not _texto(item) or line.startswith(("o jogo", "unique de")) else "",
                                 "peca": piece, "medidas": [], "parado": False, "item": item}
        return True

    def add_keyword(self, kw: str, via: str | None = None) -> int:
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

    def seed(self):
        for kw in list(self.keywords.values()):
            self.add_keyword(kw)
        if self.trilha != "desbalanceada":
            self._seed_recommended()
            return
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

    # ---------- regras de encaixe ----------
    def _families(self, name: str) -> frozenset:
        from src.lab import data
        return (data._gems_by_name().get(name.casefold()) or {}).get("families") or frozenset()

    def fits(self, c: dict, chosen: list) -> bool:
        p = c["peca"]
        if p.get("slot"):
            return not any(x.get("slot") == p["slot"] for x in chosen)
        if "lidas" in p:
            return sum("lidas" in x for x in chosen) < self.nodes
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

    def go(self) -> dict:
        start = bs.meter_plan(self.state, self.idx)
        chosen = start["supports"] + start["itens"] + start["mods"]
        self.seed()
        base = self.measure(chosen)
        self.metric = "CombinedAvg" if not (base.get("Speed") or 0) else "CombinedDPS"
        if not base.get(self.metric):
            self.metric = "CombinedAvg" if base.get("CombinedAvg") else "AverageDamage"
        first_value, cur = self.value(base), base
        rounds, stop, picked, opened = [], "", [], {}
        r = 0
        while True:
            r += 1
            cands = [c for c in self.pool.values() if not c["parado"] and c["id"] not in {x["id"] for x in chosen}
                     and self.fits(c, chosen)]
            if not cands:
                parked = any(c["parado"] for c in self.pool.values())
                stop = ("as opções que sobraram não mudaram nada no PoB ou não cabem mais (encaixes cheios)" if parked
                        else "acabaram os encaixes ou os candidatos")
                break
            cur_v, results = self.value(cur), []
            for i, c in enumerate(cands):
                if time.time() - self.t0 > self.budget:
                    break
                self.progress({"rodada": r, "testando": i + 1, "de": len(cands), "peca": c["nome"], "medicoes": self.runs,
                               "fluxo": cur_v, "escolhidas": [x["nome"] for x in picked]})
                try:
                    row = self.measure(chosen + [c["peca"]])
                except Exception as e:  # peça que o PoB recusa (nome que não acha, item quebrado): fica fora
                    c["parado"], c["erro"] = True, str(e)[:160]
                    continue
                gain, fx = _pct(self.value(row), cur_v), bs._side(cur, row, self.metric)
                c["medidas"].append({"rodada": r, "ganho": gain})
                if gain == 0 and not fx:
                    c["parado"] = True  # sem efeito agora; volta se uma keyword nova ligar nele
                results.append((gain, c, fx, row))
            timed_out = time.time() - self.t0 > self.budget
            if not results:
                stop = "acabou o tempo" if timed_out else "nenhum candidato mediu"
                break
            results.sort(key=lambda x: -x[0])
            gain, c, fx, row = results[0]
            top = [{"nome": x[1]["nome"], "ganho": x[0]} for x in results[:5]]
            worst = [{"nome": x[1]["nome"], "ganho": x[0], "efeitos": x[2]} for x in results[-3:] if x[0] < 0]
            if gain < self.min_gain:
                stop = (f"nenhuma peça somava {self.min_gain:g}% ou mais (a melhor, {c['nome']}, somava {gain:+.1f}%)"
                        + ("; o tempo também acabou" if timed_out else ""))
                rounds.append({"rodada": r, "escolhido": None, "testados": len(results), "top": top, "piores": worst})
                break
            chosen.append(c["peca"])
            picked.append(c)
            new_kws = self._opens(c, cur, row)
            for kw in new_kws:
                self.keywords[bs.plain(kw)] = kw
                self.add_keyword(kw, via=c["nome"])
            opened[c["id"]] = new_kws
            g1 = c["medidas"][0]["ganho"]
            rounds.append({"rodada": r, "escolhido": c["nome"], "id": c["id"], "tipo": c["tipo"], "como": self._how(c),
                           "keyword": c["keyword"], "via": c["via"], "de": cur_v, "para": self.value(row), "ganho": gain,
                           "ganho_na_1a": g1 if c["medidas"][0]["rodada"] < r else None, "efeitos": fx, "abriu": new_kws,
                           "linha": c["linha"], "nota": c["nota"], "testados": len(results), "top": top, "piores": worst})
            cur = row
            if timed_out:
                stop = "acabou o tempo"
                break
        report = {"data": date.today().isoformat(), "skill": self.skill, "nivel": self.level, "familia": self.family,
                  "trilha": self.trilha,
                  "metrica": self.metric, "inicio": first_value, "fim": self.value(cur),
                  "ganho_pct": _pct(self.value(cur), first_value), "rodadas": rounds, "parou": stop,
                  "candidatos": len(self.pool), "medicoes": self.runs, "segundos": round(time.time() - self.t0),
                  "sem_efeito": sorted(c["nome"] for c in self.pool.values() if c["medidas"] and all(
                      m["ganho"] == 0 for m in c["medidas"]) and c["parado"])[:40],
                  "parametros": {"trilha": self.trilha, "encaixes": self.slots, "nos": self.nodes, "min_ganho": self.min_gain, "tempo": self.budget},
                  "condicoes": ("trilha starter: só supports (sem lineage) e notáveis/keystones; " if self.trilha == "starter"
                                else "trilha desbalanceada: com uniques e lineage (um unique pode ganhar por stat bruto, não por mecânica); ")
                               + f"PoB, {self.cls} L{self.level}, arma branca {self.weapon or 'nenhuma'} (um unique de arma toma "
                               "o lugar dela), supports L1, sem árvore nem gear; notáveis e keystones como linhas de mod soltas, "
                               "sem caminho na árvore; inimigo normal do nível, sem condições ligadas"}
        report["historia"] = self.story(report)
        return {"relatorio": report, "ops": self.ops(rounds, picked, opened, report)}

    def _how(self, c: dict) -> str:
        p = c["peca"]
        return f"equipado ({p['slot']})" if p.get("slot") else "linhas de mod" if "lidas" in p else "support"

    def _opens(self, c: dict, before: dict, after: dict) -> list:
        """Recursos novos que a peça produz: pelo mapa e pela semântica do texto, e pelo que o PoB passou a calcular."""
        item, text = c["item"], []
        for m in item.get("mapa") or []:
            if m["verbo"] in OPEN_VERBS:
                text.append(m["recurso"])
        for rel in item.get("relacoes") or []:
            if rel["rel"] in OPEN_VERBS:
                text.append(rel["label"])
        text = [t for t in dict.fromkeys(text) if bs.plain(t) not in QUIET_RESOURCES]
        confirmed = [kw for stat, kw in SIDE_KEYWORDS.items() if not (before.get(stat) or 0) and (after.get(stat) or 0) > 0]
        out = (text if len(text) <= MAX_TEXT_OPENS else []) + confirmed
        seen, new = set(), []
        for kw in out:
            k = bs.plain(kw)
            if k and k not in self.keywords and k not in seen:
                seen.add(k)
                new.append(kw.lower())
        return new

    # ---------- explicar ----------
    def story(self, rep: dict) -> list:
        num = _num
        name = {"CombinedAvg": "dano por uso", "CombinedDPS": "DPS"}.get(rep["metrica"], "dano por hit")
        out = [f"{rep['skill']} sozinha (com o que já estava no fluxo): {num(rep['inicio'])} de {name}."]
        for r in rep["rodadas"]:
            if not r.get("escolhido"):
                continue
            note = f", {r['nota']}" if r.get("nota") else ""
            s = (f"Rodada {r['rodada']}: {r['escolhido']} ({r['como']}{note}, keyword {r['keyword']}) levou o fluxo de "
                 f"{num(r['de'])} para {num(r['para'])} ({_sgn(r['ganho'])}).")
            if r.get("ganho_na_1a") is not None and r["ganho_na_1a"] < self.min_gain:
                s += (f" Na rodada 1 ele somava {_sgn(r['ganho_na_1a'])}: só passou a valer depois de "
                      f"{r['via'] or 'peças escolhidas antes'}.")
            if r["abriu"]:
                s += f" Ele produz {', '.join(r['abriu'])}: as opções disso entraram na busca."
            if r.get("linha"):
                s += f" Texto: \"{r['linha']}\"."
            out.append(s)
        by_kw: dict[str, float] = {}
        for r in rep["rodadas"]:
            if r.get("escolhido"):
                by_kw[r["keyword"]] = by_kw.get(r["keyword"], 1.0) * (1 + r["ganho"] / 100)
        if by_kw:
            out.append("O que mais rendeu, por keyword (quantas vezes o número multiplicou): "
                       + " · ".join(f"{k} ×{_num(v)}"
                                    for k, v in sorted(by_kw.items(), key=lambda x: -x[1])) + ".")
        out.append(f"Parou porque {rep['parou']}. No fim: {num(rep['fim'])} ({_sgn(rep['ganho_pct'])} sobre o começo), "
                   f"{rep['medicoes']} medições em {rep['segundos']} s, {rep['candidatos']} candidatos.")
        return out

    def ops(self, rounds, picked, opened, rep) -> list:
        """Vetores para o quadro: cada escolhido em `funciona`, com a explicação no motivo."""
        out = []
        for r, c in zip([x for x in rounds if x.get("escolhido")], picked):
            kw = (opened.get(c["id"]) or [None])[0] or c["keyword"]
            origin = f"via {c['nome']}" if opened.get(c["id"]) else (f"via {c['via']}" if c["via"] else "montar sozinho")
            fx = " · ".join(f"{k} {a} → {b}" for k, (a, b) in (r["efeitos"] or {}).items())
            why = [f"Montar sozinho, rodada {r['rodada']}: o fluxo foi de {_num(r['de'])} para {_num(r['para'])} ({_sgn(r['ganho'])}, PoB)."]
            if r.get("nota"):
                why.append(r["nota"][0].upper() + r["nota"][1:] + ".")
            if r.get("ganho_na_1a") is not None and r["ganho_na_1a"] < self.min_gain:
                why.append(f"Na rodada 1 somava {_sgn(r['ganho_na_1a'])}; passou a valer depois de {c['via'] or 'peças anteriores'}.")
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
    state.setdefault("montagens", []).append({k: result["relatorio"][k] for k in
                                              ("data", "nivel", "inicio", "fim", "ganho_pct", "parou", "medicoes")})
    del state["montagens"][:-20]
    bs.save(state)
    return {"montagem": result["relatorio"], "vetores_novos": len(ops)}
