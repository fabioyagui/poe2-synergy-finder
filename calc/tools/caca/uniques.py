"""Uniques do PoB 0.27.0 só na versão atual. O PoB 0.27 separa versões por `Version:`/`{version:N}`, além de `Variant:`.
`texto(nome, rolagem)`: rolagem 0 = piso, 0.5 = meio, 1 = teto da faixa."""
import json, re
from functools import lru_cache
from pathlib import Path
RAIZ = Path(__file__).resolve().parents[3]
FAIXA = re.compile(r"\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)")
META = re.compile(r"^(League|Source|Version|Variant|Requires|Selected|Has Alt|Limited to|Radius|Implicits|Sockets|LevelReq|Rune|Upgrade)\b")

@lru_cache(None)
def blocos():
    src = Path(json.loads((RAIZ / "data/pob/engine_config.json").read_text("utf8"))["pob_src_path"]) / "Data/Uniques"
    out = {}
    for f in list(src.glob("*.lua")) + [src / "Special/New.lua"]:
        for b in re.findall(r"\[\[\r?\n(.*?)\r?\n\]\]", f.read_text("utf8"), re.S):
            ls = [x.rstrip() for x in b.splitlines() if x.strip()]
            if len(ls) > 2: out[ls[0]] = ls[1:]
    return out

def _vale(l, nv, nva):
    for k, v in re.findall(r"\{(version|variant):([^}]*)\}", l):
        n = nv if k == "version" else nva
        if n and str(n) not in [x.strip() for x in v.split(",")]: return False
    return True

def linhas(nome, rolagem=0.5):
    ls = blocos()[nome]
    nv, nva = (sum(l.startswith(p) for l in ls) for p in ("Version:", "Variant:"))
    ls = [re.sub(r"\{[^}]*\}", "", l) for l in ls if _vale(l, nv, nva)]
    def rola(m):
        a, b = float(m[1]), float(m[2]); x = a + (b - a) * rolagem
        return f"{x:g}" if "." in m[1] + m[2] else str(round(x))
    return ls[0], [FAIXA.sub(rola, l) for l in ls[1:] if not META.match(l) and not l.startswith("Grants Skill")]

def texto(nome, rolagem=0.5):
    base, m = linhas(nome, rolagem)
    return f"Rarity: UNIQUE\n{nome}\n{base}\nImplicits: 0\n" + "\n".join(m)
