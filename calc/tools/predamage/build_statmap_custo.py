"""Gera gamedata/<versão>/statmap_custo.json: linhas da árvore com a tag `StatThreshold` de `statList` do PoB.

Uso: python calc/tools/predamage/build_statmap_custo.py

Fonte: `Data/ModCache.lua` do PoB (o que o ModParser dele produziu para a linha) e `passives.json` (stat id e texto
de cada nó). Hoje a única `statList` em limiar é { "LifeCost", "LifePerSecondCost" } com `threshold = 1`
("with Spells that cost Life"): vira `stat_at_least` sobre a saída `StatSum:LifeCost+LifePerSecondCost`, que
`calc-offence/src/predamage_cost.rs` escreve (a soma, como o `EvalMod` do PoB). Só entra a linha de um stat só em
que o PoB gera um mod só, com valor = valor do stat, e só flags/keywordFlags conhecidas além do limiar.
"""
import json, re, sys
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
DATA = CALC / "gamedata" / "1.0"
POB = Path(json.loads((FINDER / "data/pob/engine_config.json").read_text(encoding="utf-8"))["pob_src_path"])
TAG = 'statList={[1]="LifeCost",[2]="LifePerSecondCost"},threshold=1,type="StatThreshold"'
SUM = "StatSum:LifeCost+LifePerSecondCost"
FLAGS = {2: "Spell"}            # ModFlag (Data/Global.lua)
KEYWORDS = {131072: "Spell"}    # KeywordFlag
ENTRY = re.compile(r'^c\["(.*?)"\]=\{\{\[1\]=\{\[1\]=\{' + re.escape(TAG) +
                   r'\},flags=(\d+),keywordFlags=(\d+),name="(\w+)",type="(\w+)",value=([\d.]+)\}\},nil\}$')


def main():
    cache = {}
    for line in (POB / "Data/ModCache.lua").read_text(encoding="utf-8").splitlines():
        m = ENTRY.match(line)
        if m:
            cache[m.group(1).lower()] = m.groups()[1:]
    out, skipped = {}, []
    for node in json.loads((DATA / "passives.json").read_text(encoding="utf-8")):
        for st in node["stats"]:
            hit = cache.get((st.get("text") or "").lower())
            if not hit or not st.get("id"):
                continue
            flags, keywords, name, kind, value = hit
            flags, keywords = int(flags), int(keywords)
            if flags not in FLAGS or keywords not in KEYWORDS or float(value) != float(st["value"]):
                skipped.append((node["id"], st["text"]))
                continue
            entry = [{"kind": kind.lower(), "mult": 1.0, "origem": "stat_id", "stat": name,
                      "when": [{"mod_flag": FLAGS[flags]}, {"keyword": KEYWORDS[keywords]},
                               {"stat_at_least": {"stat": SUM, "value": 1}}]}]
            if out.setdefault(st["id"], entry) != entry:
                raise SystemExit(f"{st['id']}: traduções diferentes entre nós")
    (DATA / "statmap_custo.json").write_text(json.dumps(out, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{len(out)} chaves em statmap_custo.json; {len(skipped)} linhas puladas {skipped[:5]}")


if __name__ == "__main__":
    main()
