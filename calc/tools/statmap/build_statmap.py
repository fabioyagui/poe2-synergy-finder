"""Gera gamedata/<versão>/passives.json (stat ids do jogo por nó) e statmap.json (stat id -> modificadores do motor).

Uso: python calc/tools/statmap/build_statmap.py [--pob <src do PoB>] [--repoe <pasta do snapshot>] [--versao 1.0]

Fontes (nada digitado à mão, fora `manual.json`):
- stat ids e valores por nó: RePoE `passive_skill_trees/Default.min.json` (snapshot que o Finder baixou);
- texto por nó: `TreeData/<versão>/tree.json` do PoB (é o que o PoB lê);
- ligação texto <-> stat id: `stat_translations` do RePoE (pairing.py);
- stat -> modificador: `Data/ModCache.lua` do PoB (o que o ModParser dele produziu para cada linha), lido por
  `dump_modcache.lua`, com a mesma regra de juntar linhas do `Classes/PassiveTree.lua`.

Uma linha só entra no statmap se **todos** os mods dela couberem no `Mod` do motor; senão fica sem entrada e o motor a
lista como não modelada. A origem de cada entrada vai em `origem`: `stat_id` (vale para qualquer valor do stat),
`texto` (chave `texto:<linha normalizada>`, valor fixo) ou `manual`.
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CALC = HERE.parents[1]
FINDER = CALC.parent
sys.path.insert(0, str(HERE))
from pairing import Translations  # noqa: E402

KINDS = {"BASE": "base", "INC": "inc", "MORE": "more", "OVERRIDE": "override", "FLAG": "flag"}
TARGETS = {"MinionModifier": "minion", "EnemyModifier": "enemy"}
ATTRIBUTE_KEYS = {"Strength": "Str", "Dexterity": "Dex", "Intelligence": "Int"}
# mult aceito com uma amostra só: o valor do mod é o do stat, a menos de sinal ou de unidade do jogo.
PLAUSIBLE = (1.0, -1.0, 1 / 60, 1 / 1000, 1 / 100, 1 / 10)


class NoFit(Exception):
    """O mod do PoB não cabe no `Mod` do motor; a mensagem é o motivo que vai para o relatório."""


def key_norm(text: str) -> str:
    """Chave de texto do statmap. `GameData::text_key` em calc-core faz o mesmo."""
    return "texto:" + re.sub(r"\s+", " ", text).strip().lower()


def engine_config() -> dict:
    return json.loads((FINDER / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))


def latest_repoe() -> Path:
    best = None
    for manifest in (FINDER / "data" / "raw" / "snapshots").glob("*/manifest.json"):
        when = json.loads(manifest.read_text(encoding="utf-8")).get("downloaded_at", "")
        if best is None or when > best[0]:
            best = (when, manifest.parent)
    if best is None:
        raise SystemExit("nenhum snapshot do RePoE em data/raw/snapshots")
    return best[1]


def enum_table(global_lua: str, name: str) -> dict[str, int]:
    """`Nome.X = 0x...` ou `Nome = { X = 1, ... }` de Data/Global.lua."""
    out = {k: int(v, 16) for k, v in re.findall(rf"^{name}\.(\w+)\s*=\s*(0x[0-9A-Fa-f]+)", global_lua, re.M)}
    block = re.search(rf"^{name} = \{{[ \t]*\n(.*?)^\}}", global_lua, re.M | re.S)
    if block:
        out.update({k: int(v) for k, v in re.findall(r"^\s*(\w+)\s*=\s*(\d+)\s*,", block.group(1), re.M)})
    return out


class Converter:
    """Mod do PoB (ModCache) -> entrada do statmap, ou NoFit com o motivo."""

    def __init__(self, global_lua: str):
        flags = enum_table(global_lua, "ModFlag")
        self.mod_flags = {v: k for k, v in flags.items() if bin(v).count("1") == 1}
        keywords = enum_table(global_lua, "KeywordFlag")
        self.match_all = keywords.pop("MatchAll")
        self.keywords = {v: k for k, v in keywords.items()}
        self.skill_types = {v: k for k, v in enum_table(global_lua, "SkillType").items()}
        # `Mod::scale` (PercentStat, limitTotal): só quem grava num formato que tem o campo liga isto (o statmap
        # da árvore liga; o itemmap da parte Itens ainda não tem `scale` e continua recusando essas tags).
        self.allow_scale = False

    def bits(self, value: int, names: dict[int, str], what: str) -> list[str]:
        out, bit = [], 1
        while bit <= value:
            if value & bit:
                if bit not in names:
                    raise NoFit(f"{what} desconhecida {hex(bit)}")
                out.append(names[bit])
            bit <<= 1
        return out

    @staticmethod
    def only(tag: dict, allowed: set[str]) -> None:
        extra = set(tag) - allowed - {"type"}
        if extra:
            raise NoFit(f"tag {tag['type']} com {', '.join(sorted(extra))}")

    @staticmethod
    def any_of(conds: list) -> dict:
        return conds[0] if len(conds) == 1 else {"any": conds}

    def convert(self, mod: dict) -> dict:
        if mod["type"] == "LIST" and mod["name"] in TARGETS:
            # MinionModifier / EnemyModifier: o mod de dentro é dado aos minions ou ao inimigo (`Mod::target`).
            # Tag no mod de fora é condição de quem dá, e o `when` do motor é avaliado em quem recebe: não cabe.
            inner = mod["value"]
            if mod.get("_tags") or set(inner) != {"mod"} or mod.get("flags") or mod.get("keywordFlags"):
                raise NoFit(f"{mod['name']} com condição em quem dá")
            if inner["mod"]["type"] == "LIST":
                raise NoFit(f"{mod['name']} com tipo LIST ({inner['mod']['name']})")
            return dict(self.convert(inner["mod"]), target=TARGETS[mod["name"]])
        kind = KINDS.get(mod["type"])
        if kind is None:
            raise NoFit(f"tipo {mod['type']} ({mod['name']})")
        value = mod.get("value")
        if kind == "flag":
            value = 1.0
        elif isinstance(value, bool) or not isinstance(value, (int, float)):
            raise NoFit(f"valor não numérico ({mod['name']})")
        when, per, scale = [], None, {}
        for name in self.bits(int(mod.get("flags", 0)), self.mod_flags, "ModFlag"):
            when.append({"mod_flag": name})
        kw = int(mod.get("keywordFlags", 0))
        if kw:
            names = [{"keyword": n} for n in self.bits(kw & ~self.match_all, self.keywords, "KeywordFlag")]
            when.extend(names if kw & self.match_all else [self.any_of(names)])
        for tag in mod.get("_tags", []):
            t = tag.get("type")
            if t == "Condition":
                self.only(tag, {"var", "varList", "neg"})
                cond = self.any_of([{"flag": v} for v in (tag.get("varList") or [tag["var"]])])
                when.append({"not": cond} if tag.get("neg") else cond)
            elif t == "ActorCondition":
                self.only(tag, {"actor", "var", "varList", "neg"})
                if tag.get("actor") != "enemy" or not (tag.get("var") or tag.get("varList")):
                    raise NoFit(f"tag ActorCondition de {tag.get('actor')}")
                cond = self.any_of([{"enemy_flag": v} for v in (tag.get("varList") or [tag["var"]])])
                when.append({"not": cond} if tag.get("neg") else cond)
            elif t == "SkillType":
                self.only(tag, {"skillType", "skillTypeList", "neg"})
                ids = tag.get("skillTypeList") or [tag["skillType"]]
                if any(i not in self.skill_types for i in ids):
                    raise NoFit("SkillType desconhecido")
                cond = self.any_of([{"skill_type": self.skill_types[i]} for i in ids])
                when.append({"not": cond} if tag.get("neg") else cond)
            elif t in ("Multiplier", "PerStat"):
                self.only(tag, {"var", "div", "limit", "limitTotal"} if t == "Multiplier" else {"stat", "div", "limit", "limitTotal"})
                if per is not None:
                    raise NoFit("dois 'por' no mesmo mod")
                per = {"stat": "Multiplier:" + tag["var"] if t == "Multiplier" else tag["stat"], "div": tag.get("div", 1)}
                if tag.get("limitTotal"):
                    # limitTotal: o teto é do valor já multiplicado, não do contador (`Scale::limit_total`).
                    if "limit" not in tag or "limit_total" in scale:
                        raise NoFit(f"tag {t} com limitTotal sem limit")
                    scale["limit_total"] = tag["limit"]
                elif "limit" in tag:
                    per["limit"] = tag["limit"]
            elif t == "PercentStat":
                # ceil(valor × saída[stat] × percent/100): `Scale::percent_of`. Só do próprio ator e com percent fixo.
                self.only(tag, {"stat", "statList", "percent", "floor", "limit"})
                if "percent" not in tag or "percent_of" in scale:
                    raise NoFit("tag PercentStat sem percent fixo")
                pct = {"stats": tag.get("statList") or [tag["stat"]], "percent": float(tag["percent"])}
                if tag.get("floor"):
                    pct["floor"] = True
                if "limit" in tag:
                    pct["limit"] = tag["limit"]
                scale["percent_of"] = pct
            elif t == "MultiplierThreshold":
                self.only(tag, {"var", "threshold", "upper"})
                key = "stat_at_most" if tag.get("upper") else "stat_at_least"
                when.append({key: {"stat": "Multiplier:" + tag["var"], "value": tag["threshold"]}})
            elif t == "StatThreshold":
                self.only(tag, {"stat", "threshold", "upper"})
                key = "stat_at_most" if tag.get("upper") else "stat_at_least"
                when.append({key: {"stat": tag["stat"], "value": tag["threshold"]}})
            elif t == "Global":
                continue  # marca de item (mod global, não local); o EvalMod do PoB não a lê
            else:
                raise NoFit(f"tag {t}")
        out = {"stat": mod["name"], "kind": kind, "value": float(value)}
        if when:
            out["when"] = when
        if per:
            out["per"] = per
        if scale:
            if not self.allow_scale:
                raise NoFit("tag PercentStat" if "percent_of" in scale else "tag Multiplier com limitTotal")
            out["scale"] = scale
        return out


def pob_units(lines: list[str], cache: dict) -> list[dict]:
    """Agrupa as linhas de um nó como `PassiveTree.lua` (ProcessStats): linha que não fecha sozinha tenta fechar
    junto com as seguintes. Devolve [{"first", "count", "mods" | None, "why"}]."""
    units, i = [], 0
    while i < len(lines):
        entry = cache.get(lines[i])
        mods, extra, count = (entry[0], entry[1], 1) if entry else (None, None, 1)
        if mods is None or extra:
            comb = lines[i]
            for end in range(i + 1, len(lines)):
                comb += " " + lines[end]
                e = cache.get(comb)
                if e and e[0] is not None and not e[1]:
                    mods, extra, count = e[0], None, end - i + 1
                    break
        why = "" if mods is not None and not extra else "o PoB não lê a linha" if mods is None else "o PoB lê só parte da linha"
        units.append({"first": i, "count": count, "mods": mods if not why else None, "why": why})
        i += count
    return units


def split_lines(stats: list[str]) -> list[str]:
    return [l for s in stats for l in s.split("\n")]


def close(a: float, b: float) -> bool:
    return abs(a - b) <= 1e-9 * max(1.0, abs(a), abs(b))


def template(entry: dict, mult: float) -> dict:
    out = {k: v for k, v in entry.items() if k != "value"}
    out["mult"] = 1.0 if entry["kind"] == "flag" else mult
    return out


def same(a: list[dict], b: list[dict]) -> bool:
    if len(a) != len(b):
        return False
    for x, y in zip(a, b):
        if {k: v for k, v in x.items() if k != "mult"} != {k: v for k, v in y.items() if k != "mult"} or not close(x["mult"], y["mult"]):
            return False
    return True


class Builder:
    def __init__(self, pob: Path, repoe: Path, versao: str):
        self.pob, self.repoe, self.versao = pob, repoe, versao
        self.tree = json.loads((pob / "TreeData" / versao.replace(".", "_") / "tree.json").read_text(encoding="utf-8"))
        self.passives = json.loads((repoe / "passive_skill_trees" / "Default.min.json").read_text(encoding="utf-8"))["passives"]
        self.tr = Translations([json.loads((repoe / "stat_translations" / f).read_text(encoding="utf-8"))
                                for f in ("passive_skill_stat_descriptions.min.json", "stat_descriptions.min.json")])
        dump = subprocess.run([engine_config()["luajit_path"], str(HERE / "dump_modcache.lua"), str(pob).replace("\\", "/")],
                              capture_output=True, check=True)
        self.cache = json.loads(dump.stdout.decode("utf-8"))
        self.conv = Converter((pob / "Data" / "Global.lua").read_text(encoding="utf-8"))
        self.conv.allow_scale = True
        manual_path = HERE / "manual.json"
        self.manual = json.loads(manual_path.read_text(encoding="utf-8")) if manual_path.exists() else {}
        # Chaves que outra parte já traduz no seu `gamedata/<versão>/statmap_*.json` (o motor só usa as de lá quando
        # `statmap.json` não tem a chave): aqui ficam de fora, para a linha continuar chegando ao módulo dela.
        self.reserved: dict[str, str] = {}
        for other in sorted((CALC / "gamedata" / versao).glob("statmap_*.json")):
            for key in json.loads(other.read_text(encoding="utf-8")):
                self.reserved.setdefault(key, other.name)
        self.units: list[dict] = []          # todas as unidades (linha ou grupo de linhas) de todos os nós
        self.why = collections.Counter()     # motivo -> quantas unidades

    # ---- 1. unidades por nó ----
    def node_units(self, stats: dict, lines: list[str]) -> list[dict]:
        paired, orphans = self.tr.pair(stats, lines)
        if not stats:
            for p in paired:
                p["ids"] = self.tr.reverse(p["text"])
        out = []
        for u in pob_units(lines, self.cache):
            span = range(u["first"], u["first"] + u["count"])
            ids: dict[str, float] = {}
            known = True
            for j in span:
                if paired[j]["ids"] is None:
                    known = False
                else:
                    ids.update(paired[j]["ids"])
            unit = {"text": " ".join(lines[j] for j in span), "ids": ids if known and ids else {}, "paired": known and bool(ids),
                    "why": u["why"], "entries": None}
            if u["mods"] is not None:
                if not u["mods"]:
                    unit["why"] = "o PoB reconhece a linha mas não gera mod"
                else:
                    try:
                        unit["entries"] = [self.conv.convert(m) for m in u["mods"]]
                    except NoFit as e:
                        unit["why"] = f"não cabe no Mod do motor: {e}"
            owner = next((self.reserved[k] for k in list(ids) + [key_norm(unit["text"])] if k in self.reserved), None)
            if owner:
                unit["entries"], unit["why"] = None, f"traduzido por outra parte em {owner}"
            out.append(unit)
        for sid in orphans:
            out.append({"text": "", "ids": {sid: stats[sid]}, "paired": True, "why": "stat sem linha de texto no PoB",
                        "entries": None, "orphan": True})
        self.units.extend(out)
        return out

    # ---- 2. proposta por stat id ----
    def propose(self, unit: dict) -> dict[str, list[dict]] | None:
        """{stat_id: [entrada com mult]} para a unidade, ou None se a divisão por stat não é segura."""
        ids, entries = unit["ids"], unit["entries"]
        if not unit["paired"] or entries is None or any(v == 0 for v in ids.values()):
            return None
        if len(ids) == 1:
            (sid, v), = ids.items()
            return {sid: [template(e, e["value"] / v) for e in entries]}
        out: dict[str, list[dict]] = {sid: [] for sid in ids}
        for e in entries:
            if e["kind"] == "flag":
                return None
            cands = [sid for sid, v in ids.items() if close(abs(e["value"]), abs(v))]
            if len(cands) != 1:
                return None
            out[cands[0]].append(template(e, e["value"] / ids[cands[0]]))
        return out if all(out.values()) else None

    def solve(self) -> None:
        """Decide a origem de cada unidade modelável: por stat id quando todas as unidades que usam o stat concordam."""
        proposals = [(u, self.propose(u)) for u in self.units if u["entries"] is not None]
        by_stat: dict[str, list] = collections.defaultdict(list)
        samples: dict[str, set] = collections.defaultdict(set)
        tainted: set[str] = set()
        for u, p in proposals:
            for sid, v in u["ids"].items():
                samples[sid].add(v)
                if p is None:
                    tainted.add(sid)
                else:
                    by_stat[sid].append(p[sid])
        # stat que também aparece numa linha que o PoB não lê (ou que não cabe): não pode valer por id
        for u in self.units:
            if u["entries"] is None and not u.get("orphan"):
                tainted.update(u["ids"])
        for sid, plist in by_stat.items():
            if any(not same(plist[0], p) for p in plist[1:]):
                tainted.add(sid)
            elif len(samples[sid]) == 1:
                v = next(iter(samples[sid]))
                if v != 1 and any(e["kind"] != "flag" and not any(close(e["mult"], m) for m in PLAUSIBLE) for e in plist[0]):
                    tainted.add(sid)
        changed = True
        while changed:  # uma unidade com um stat recusado vai inteira para texto, e leva os outros stats dela
            changed = False
            for u, p in proposals:
                if p is not None and any(s in tainted for s in u["ids"]) and not all(s in tainted for s in u["ids"]):
                    tainted.update(u["ids"])
                    changed = True
        self.statmap: dict[str, list[dict]] = {}
        for u, p in proposals:
            if p is not None and not any(s in tainted for s in u["ids"]):
                u["origin"] = "stat_id"
                for sid, entries in p.items():
                    self.statmap.setdefault(sid, [dict(e, origem="stat_id") for e in entries])
            else:
                u["origin"] = "texto"
                self.statmap.setdefault(key_norm(u["text"]), [dict(template(e, e["value"]), origem="texto") for e in u["entries"]])
        for key, rule in self.manual.get("statmap", {}).items():
            self.statmap[key] = [dict(e, origem="manual") for e in rule["entries"]]
        for u in self.units:
            if u["entries"] is None:
                keys = list(u["ids"]) or [key_norm(u["text"])]
                if all(k in self.statmap and self.statmap[k] and self.statmap[k][0]["origem"] == "manual" for k in keys):
                    u["origin"] = "manual" if u["ids"] else "manual_texto"
                else:
                    u["origin"] = None
                    self.why[u["why"]] += 1

    # ---- 3. saída ----
    @staticmethod
    def stat_lines(units: list[dict]) -> list[dict]:
        out = []
        for u in units:
            if u.get("origin") in ("texto", "manual_texto") or not u["ids"]:
                line = {"id": "", "value": 1, "text": u["text"]}
                if u["ids"]:
                    line["ids"] = u["ids"]
                out.append(line)
            else:
                for n, (sid, v) in enumerate(u["ids"].items()):
                    out.append({"id": sid, "value": v, "text": u["text"] if n == 0 else ""})
        return out

    def run(self) -> tuple[list[dict], dict, dict]:
        nodes = []
        for node in self.tree["nodes"].values():
            if "skill" not in node:
                continue
            repoe = self.passives.get(str(node["skill"]), {})
            kind = ("keystone" if node.get("isKeystone") else "notable" if node.get("isNotable")
                    else "socket" if node.get("isJewelSocket") else "attribute" if node.get("isAttribute") else "small")
            rec = {"id": node["skill"], "name": node.get("name", ""), "kind": kind, "ascendancy": node.get("ascendancyName"),
                   "_units": [] if kind == "attribute" else self.node_units(repoe.get("stats", {}), split_lines(node.get("stats", []))),
                   "_options": {}}
            options = node.get("options") or []
            for opt in (options if isinstance(options, list) else [dict(v, _key=k) for k, v in options.items()]):
                if "stats" not in opt:
                    continue  # opção que só troca nome ou moldura
                key = opt.get("_key") or ATTRIBUTE_KEYS.get(opt.get("name"), opt.get("name"))
                if node.get("isMultipleChoiceVariant") and "effectId" in opt:
                    key = str(opt["effectId"])  # a escolha vem do `<VariantOverride effectId>` do PoB
                elif kind != "attribute" and "_key" not in opt:
                    continue
                if "_key" in opt and split_lines(opt["stats"]) == split_lines(node.get("stats", [])):
                    continue  # a classe troca só o nome ou o ícone
                stats = self.passives.get(str(opt.get("id")), {}).get("stats", {})
                rec["_options"][key] = self.node_units(stats, split_lines(opt["stats"]))
            nodes.append(rec)
        self.solve()
        report = self.report(nodes)
        for rec in nodes:
            rec["stats"] = self.stat_lines(rec.pop("_units"))
            options = {k: self.stat_lines(v) for k, v in rec.pop("_options").items()}
            if options:
                rec["options"] = options
        return sorted(nodes, key=lambda n: n["id"]), dict(sorted(self.statmap.items())), report

    def report(self, nodes: list[dict]) -> dict:
        full = part = none = empty = 0
        missing = collections.Counter()
        for rec in nodes:
            units = [u for u in rec["_units"] if not u.get("orphan")]
            if rec["kind"] == "attribute":
                units = [u for us in rec["_options"].values() for u in us if not u.get("orphan")]
            if not units:
                empty += 1
                continue
            ok = sum(u.get("origin") is not None for u in units)
            full, part, none = full + (ok == len(units)), part + (0 < ok < len(units)), none + (ok == 0)
            for u in units:
                if u.get("origin") is None:
                    missing[re.sub(r"\d+(\.\d+)?", "#", u["text"])] += 1
        origins = collections.Counter(e[0]["origem"] if e else "vazio" for e in self.statmap.values())
        unit_origin = collections.Counter(str(u.get("origin")) for u in self.units if not u.get("orphan"))
        return {"nos": {"total": len(nodes), "todos_modelados": full, "em_parte": part, "nada": none, "sem_stats": empty},
                "statmap_por_origem": dict(origins), "linhas_por_origem": dict(unit_origin),
                "motivos_nao_modelado": dict(self.why.most_common()),
                "linhas_nao_modeladas_mais_frequentes": missing.most_common(40),
                "stats_sem_linha_no_pob": sorted({s for u in self.units if u.get("orphan") for s in u["ids"]}),
                "handlers_de_traducao_desconhecidos": sorted(self.tr.unknown_handlers)}


def write(path: Path, value) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{path.relative_to(CALC)}: {path.stat().st_size} bytes")


def generate(pob: Path | None = None, repoe: Path | None = None, versao: str = "1.0") -> dict:
    """Grava passives.json, statmap.json e tools/statmap/report.json; devolve o relatório."""
    pob = Path(pob or engine_config()["pob_src_path"])
    repoe = Path(repoe) if repoe else latest_repoe()
    b = Builder(pob, repoe, versao)
    nodes, statmap, report = b.run()
    manifest = json.loads((repoe / "manifest.json").read_text(encoding="utf-8"))
    report["fontes"] = {"stat_ids": f"RePoE {manifest.get('repoe_version')} passive_skill_trees/Default.min.json + stat_translations",
                        "texto": f"PoB {pob.parent.name} TreeData/{versao.replace('.', '_')}/tree.json",
                        "mods": f"PoB {pob.parent.name} Data/ModCache.lua"}
    out = CALC / "gamedata" / versao
    out.mkdir(parents=True, exist_ok=True)
    write(out / "passives.json", nodes)
    write(out / "statmap.json", statmap)
    write(HERE / "report.json", report)
    return report


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--pob")
    ap.add_argument("--repoe")
    ap.add_argument("--versao", default="1.0")
    args = ap.parse_args()
    report = generate(args.pob, args.repoe, args.versao)
    print(json.dumps({k: report[k] for k in ("nos", "statmap_por_origem", "linhas_por_origem", "motivos_nao_modelado")}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
