"""Lista as skills do PoB com função própria (`preDamageFunc` e afins) e diz quais estão no registro do motor.

Uso: python calc/tools/predamage/list_funcs.py
Lê `Data/Skills/*.lua` do PoB instalado (caminho em data/pob/engine_config.json) e
`calc/crates/calc-offence/src/predamage.rs`.
"""
import json, re
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
POB = Path(json.loads((CALC.parent / "data/pob/engine_config.json").read_text(encoding="utf-8"))["pob_src_path"])
registry = set(re.findall(r'^\s*\("(\w+)",', (CALC / "crates/calc-offence/src/predamage.rs").read_text(encoding="utf-8"), re.M))
found = []
for path in sorted((POB / "Data/Skills").glob("*.lua")):
    skill = None
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        m = re.match(r'skills\["(\w+)"\]', line)
        if m:
            skill = m.group(1)
        m = re.search(r"\b(\w+Func)\s*=\s*function", line)
        if m:
            found.append((path.name, n, skill, m.group(1)))
for name, n, skill, func in found:
    print(f"{'ok   ' if skill in registry else 'FORA '} {skill:28} {func:14} {name}:{n}")
print(f"{len(found)} funções; {sum(1 for f in found if f[2] in registry)} no registro; "
      f"tipos: {sorted(set(f[3] for f in found))}")
