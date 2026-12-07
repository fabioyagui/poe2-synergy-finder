"""Condições do jogo: o que o texto exige ("while on Low Life", "if you've Hit Recently", "against Ignited enemies").

Fonte: o próprio PoB 2 instalado.
- Frases: `Modules/ModParser.lua` (`preFlagList` e `modTagList`), cada frase com a condição que ela vira
  (`Condition:<var>` do personagem, `ActorCondition` do inimigo, do dono do minion ou do jogador).
- Config: `Modules/ConfigOptions.lua`, as opções de caixa que ligam `Condition:<var>` (`modList` = você,
  `enemyModList` = inimigo, `MinionModifier` = minions).
- O que o jogo oferece hoje: a condição tem de aparecer em pelo menos um texto do PoE 2 (catálogo RePoE e itens do
  PoB, o mesmo índice do brainstorm). O PoB ainda carrega frases e opções do PoE 1; essas ficam em `sem_texto`.

Frase -> condição é a leitura do PoB, não prova de mecânica. Frase gerada por captura (`enemies (%a+) by you`) não
entra: o estado do inimigo já vem pelas frases fixas e pelo mapa de economia.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

ACTOR_LABEL = {"self": "você", "enemy": "inimigo", "minion": "minion", "parent": "dono do minion", "player": "jogador"}
ACTOR_PREFIX = {"self": "", "enemy": "Enemy ", "minion": "Minion ", "parent": "Owner ", "player": "Player "}
TAG_LISTS = ("modFlagList", "preFlagList", "modTagList")

# Classe da condição, pelo nome da variável do PoB. "estado" é o que o personagem ou o inimigo vive em combate
# (Low Life, Hit Recently, Ignited); "equipamento" é o que se segura; "técnica" é filtro de tipo do próprio PoB.
_EQUIP = re.compile(r"^(?:Using|Wielding|DualWielding|Holding|{Hand}|MainHand|OffHand|Have.*Equipped|.*Equipped$)")
_TECH = re.compile(r"(?:HasDamage$|^CriticalStrike$|Skill$|^SupportedBy|^ConnectedTo|^CanUse|Attack$|^Effective$|^Combat$"
                   r"|^AffectedByAura$|^BetweenYouAndLinkedTarget$|^averageRepeat$)")


def kind_of(var: str) -> str:
    if _EQUIP.search(var):
        return "equipamento"
    if _TECH.search(var):
        return "técnica"
    return "estado"


def humanize(var: str) -> str:
    """'HitRecently' -> 'Hit Recently'; 'OnConsecratedGround' -> 'On Consecrated Ground'."""
    v = var.replace("{Hand}", "Hand ")
    v = re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", v)
    return re.sub(r"\s+", " ", v).strip()


def label_of(actor: str, var: str) -> str:
    prefix = ACTOR_PREFIX.get(actor, actor.title() + " ")
    name = humanize(var)
    return name if prefix and name.startswith(prefix) else prefix + name


# ---------- padrão Lua -> regex ----------
_LUA_CLASS = {"a": "[a-z]", "A": "[^a-z]", "d": r"\d", "D": r"\D", "s": r"\s", "S": r"\S", "w": r"\w", "W": r"\W",
              "l": "[a-z]", "u": "[A-Z]", "p": r"[^\w\s]"}
_ANCHOR = r"(?:^|(?<=, )|(?<=\. )|(?<=\n))"


def lua_to_regex(pat: str) -> str:
    """Padrão Lua do ModParser para regex do Python. `^` vira início do texto ou de uma oração."""
    out, i, in_set = [], 0, False
    while i < len(pat):
        c = pat[i]
        if c == "%" and i + 1 < len(pat):
            n = pat[i + 1]
            out.append(_LUA_CLASS.get(n, re.escape(n)) if not in_set else (_LUA_CLASS.get(n, re.escape(n)).strip("[]")))
            i += 2
            continue
        if in_set:
            out.append("\\]" if c == "]" and False else c)
            if c == "]":
                in_set = False
        elif c == "[":
            in_set = True
            out.append(c)
        elif c == "^" and i == 0:
            out.append(_ANCHOR)
        elif c == "-" and out and i > 0:
            out.append("*?")  # quantificador preguiçoso do Lua
        elif c in ".?*+()":
            out.append(c)
        elif c == "$":
            out.append("$")
        else:
            out.append(re.escape(c))
        i += 1
    return "".join(out)


# ---------- leitura do PoB ----------
def _modules_dir() -> Path:
    from src.lab import data
    return data.pob_data_dir().parent / "Modules"


def _table_body(text: str, name: str) -> str:
    start = text.find(f"local {name} = {{")
    if start < 0:
        return ""
    end = text.find("\n}\n", start)
    return text[start:end]


_ENTRY = re.compile(r'^\t\["((?:[^"\\]|\\.)*)"\]\s*=\s*', re.M)
_TAG = re.compile(r'type = "(Condition|ActorCondition)"(?:, actor = "(\w+)")?, var = "([\w{}]+)"(, neg = true)?')


def parse_phrases(modparser: str) -> list[dict]:
    """Frases fixas -> condições. Uma frase com várias tags (playerTagList) vira várias linhas."""
    rows = []
    for table in TAG_LISTS:
        body = _table_body(modparser, table)
        entries = list(_ENTRY.finditer(body))
        for k, m in enumerate(entries):
            chunk = body[m.end(): entries[k + 1].start() if k + 1 < len(entries) else len(body)]
            phrase = m.group(1).replace('\\"', '"')
            for t in _TAG.finditer(chunk):
                kind, actor, var, neg = t.groups()
                if "gsub" in var or not var:
                    continue
                apply_enemy = "applyToEnemy = true" in chunk and kind == "Condition" and "playerTag" not in chunk
                who = actor or ("enemy" if apply_enemy else "self")
                rows.append({"frase": phrase, "ator": who, "var": var, "neg": bool(neg)})
    return rows


_OPTION = re.compile(r'^\t\{ var = "(\w+)", type = "(\w+)", label = "((?:[^"\\]|\\.)*)"', re.M)
_SET = re.compile(r'(enemyModList|modList):NewMod\("(MinionModifier|Condition:(\w+))"')
_MINION = re.compile(r'createMod\("Condition:(\w+)"')


def parse_config(config: str) -> dict:
    """(ator, var) -> opções de caixa do PoB que ligam a condição ({var, label})."""
    out: dict[tuple, list] = {}
    opts = list(_OPTION.finditer(config))
    for k, m in enumerate(opts):
        var, typ, label = m.groups()
        if typ != "check":
            continue
        block = config[m.start(): opts[k + 1].start() if k + 1 < len(opts) else len(config)]
        label = re.sub(r"\^x[0-9A-Fa-f]{6}|\^\d", "", label)
        for s in _SET.finditer(block):
            target, what, cond = s.groups()
            if what == "MinionModifier":
                for c in _MINION.findall(block[s.start():s.start() + 200]):
                    out.setdefault(("minion", c), []).append({"var": var, "label": label})
            elif cond:
                actor = "enemy" if target == "enemyModList" else "self"
                out.setdefault((actor, cond), []).append({"var": var, "label": label})
    return out


@lru_cache(maxsize=1)
def pob_conditions() -> tuple:
    """Todas as condições que o PoB conhece (frases + config), sem olhar o texto do jogo."""
    mods = _modules_dir()
    phrases = parse_phrases((mods / "ModParser.lua").read_text(encoding="utf-8"))
    config = parse_config((mods / "ConfigOptions.lua").read_text(encoding="utf-8"))
    by_key: dict[tuple, dict] = {}

    def get(actor, var):
        key = (actor, var)
        if key not in by_key:
            by_key[key] = {"id": f"{actor}:{var}", "ator": actor, "ator_label": ACTOR_LABEL.get(actor, actor), "var": var,
                           "nome": label_of(actor, var), "classe": kind_of(var), "frases": [], "config": []}
        return by_key[key]

    for p in phrases:
        c = get(p["ator"], p["var"])
        if p["frase"] not in c["frases"]:
            c["frases"].append(p["frase"])
    for (actor, var), opts in config.items():
        get(actor, var)["config"] = opts
    return tuple(by_key.values())


def _compile(phrases: list[str]):
    out = []
    for p in phrases:
        try:
            out.append(re.compile(lua_to_regex(p)))
        except re.error:
            continue
    return out


def match_texts(cond: dict, texts) -> list[str]:
    rx = cond.get("_rx")
    if rx is None:
        rx = cond["_rx"] = _compile(cond["frases"])
    return [t for t in texts if any(r.search(t.lower()) for r in rx)]


def scan(items: dict) -> dict:
    """{id da condição: [ids dos itens cujo texto a lê]} sobre o índice do brainstorm (id -> {textos})."""
    conds = [dict(c) for c in pob_conditions() if c["frases"]]
    for c in conds:
        c["_rx"] = _compile(c["frases"])
    hits: dict[str, list] = {c["id"]: [] for c in conds}
    for iid, it in items.items():
        low = [t.lower() for t in it.get("textos") or []]
        if not low:
            continue
        for c in conds:
            if any(r.search(t) for r in c["_rx"] for t in low):
                hits[c["id"]].append(iid)
    return hits


def public(cond: dict, n: int, resource: str | None = None) -> dict:
    out = {k: v for k, v in cond.items() if not k.startswith("_")}
    out["n_textos"] = n
    out["recurso"] = resource
    return out


_MAIN_PREFIX = {"self": "condition", "enemy": "conditionEnemy", "minion": "minionsCondition"}


def main_option(cond: dict) -> dict | None:
    """A opção de config que liga só esta condição (conditionLowLife), não uma variante que também a liga
    (conditionHitSpellRecently liga HitRecently, a Whirlwind liga o Ignite do inimigo)."""
    opts = cond.get("config") or []
    want = (_MAIN_PREFIX.get(cond["ator"], "condition") + cond["var"]).casefold()
    exact = [o for o in opts if o["var"].casefold() == want]
    if exact:
        return exact[0]
    loose = [o for o in opts if o["var"].casefold().startswith(_MAIN_PREFIX.get(cond["ator"], "condition").casefold())]
    return loose[0] if len(opts) == 1 and loose else (exact or loose or [None])[0]


def config_values(cond: dict) -> dict:
    """Variável de config do PoB que liga a condição ({} quando o PoB não tem opção para ela)."""
    o = main_option(cond)
    return {o["var"]: True} if o else {}


# ---------- condições do texto do jogo que o PoB não lê ----------
_CLAUSE = re.compile(r"(?:^|, |\b)((?:while|if you(?:'ve| have)|against (?:enemies|targets)) [^,.;\n]{3,60}?)(?=[,.;\n]|$)")
# escopo da própria skill ("while active", "while using this skill"): não é condição de build
_LOCAL = re.compile(r"\b(?:supported skills?|this (?:skill|gem|buff)|the (?:skill|buff|spike|barrier|storm)|while active$"
                    r"|while using (?:it|them|skill|the skill|other skills)|within it|inside it|while being used"
                    r"|engulfed in wisps|standing in the sigil|remain frozen|the marked target|this buff lasts)\b")
_ENEMY_CLAUSE = re.compile(r"^against |\b(?:enemy|enemies|targets?|they)\b")


def text_clauses(items: dict, pob_rx: list) -> dict:
    """{oração normalizada: [ids]} das condições escritas no jogo que nenhuma frase do PoB cobre."""
    out: dict[str, list] = {}
    for iid, it in items.items():
        for t in it.get("textos") or []:
            low = t.lower()
            for m in _CLAUSE.finditer(low):
                clause = re.sub(r"\d+(?:\.\d+)?", "#", m.group(1)).strip()
                if _LOCAL.search(clause):
                    continue
                if any((h := r.search(low)) and m.start() - 2 <= h.start() <= m.end() for r in pob_rx):
                    continue
                ids = out.setdefault(clause, [])
                if iid not in ids:
                    ids.append(iid)
    return out


_STEM = {"frozen": "freeze", "bleeding": "bleed", "shapeshifted": "shapeshift", "heavy stunned": "heavy stun",
         "armour fully broken": "armour break", "armour broken": "armour break", "has exposure": "exposure"}


def resource_for(cond: dict, resources: set) -> str | None:
    """Recurso do mapa de economia que corresponde à condição (Ignited -> ignite, Low Life -> low life)."""
    h = humanize(cond["var"]).lower()
    for c in (_STEM.get(h), h, h[:-2] if h.endswith("ed") else None, h[:-1] if h.endswith("d") else None,
              h[:-3] if h.endswith("ing") else None):
        if c and c in resources:
            return c
    return None


def build(items: dict, resources: set = frozenset()) -> dict:
    """Todas as condições que o jogo oferece, sobre o índice do brainstorm:
    pob (frase lida pelo PoB, com a opção de config), texto (frase do jogo que o PoB não lê), sem_texto (o PoB
    conhece, mas nenhum texto do PoE 2 usa: herança do PoE 1) e por_item {id do item: [rótulos]}."""
    conds = [dict(c) for c in pob_conditions()]
    rx_all = []
    for c in conds:
        c["_rx"] = _compile(c["frases"])
        rx_all += c["_rx"]
    hits: dict[str, list] = {c["id"]: [] for c in conds}
    lows = {iid: [t.lower() for t in it.get("textos") or []] for iid, it in items.items()}
    for c in conds:
        if not c["_rx"]:
            continue
        for iid, low in lows.items():
            if low and any(r.search(t) for r in c["_rx"] for t in low):
                hits[c["id"]].append(iid)
    pob, missing = [], []
    for c in conds:
        row = public(c, len(hits[c["id"]]), resource_for(c, resources))
        row["config_principal"] = (main_option(c) or {}).get("var")
        row["ids"] = hits[c["id"]]
        (pob if row["ids"] else missing).append(row)
    texto = []
    for clause, ids in text_clauses(items, rx_all).items():
        texto.append({"id": "texto:" + clause, "ator": "enemy" if _ENEMY_CLAUSE.search(clause) else "self",
                      "nome": clause[0].upper() + clause[1:], "classe": "texto", "frases": [clause], "config": [],
                      "config_principal": None, "recurso": None, "n_textos": len(ids), "ids": ids})
    for row in texto:
        row["ator_label"] = ACTOR_LABEL[row["ator"]]
    por_item: dict[str, list] = {}
    for row in pob + texto:
        for iid in row["ids"]:
            por_item.setdefault(iid, []).append(row["nome"])
    key = lambda r: (-r["n_textos"], r["nome"])
    return {"pob": sorted(pob, key=key), "texto": sorted(texto, key=key),
            "sem_texto": sorted(missing, key=lambda r: r["nome"]), "por_item": por_item}
