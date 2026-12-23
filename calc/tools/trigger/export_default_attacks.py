"""Gera `crates/calc-offence/src/trigger_default.rs`: os ataques padrão que o PoB cria por par de armas.

Uso: python calc/tools/trigger/export_default_attacks.py
Fonte: `Data/CharacterMeleeSkills.lua` do PoB instalado (classe da mão principal -> classe da mão secundária ->
ids de gem do jogo) e `gamedata/1.0/skills.json` (`gems[*].game_id` -> efeito). É a tabela que
`itemLib.getDefaultSkills` (Modules/ItemTools.lua) consulta; o PoB cria um grupo "Default Attack" por skill
(Modules/CalcSetup.lua) e essas skills entram em `env.player.activeSkillList`, onde `calcs.triggers` procura a
skill de origem de um gatilho. Nada é digitado à mão: rode de novo quando o PoB mudar.
"""
import json
import re
from pathlib import Path

CALC = Path(__file__).resolve().parents[2]
FINDER = CALC.parent
cfg = json.loads((FINDER / "data" / "pob" / "engine_config.json").read_text(encoding="utf-8"))
src = Path(cfg["pob_src_path"])
text = (src / "Data" / "CharacterMeleeSkills.lua").read_text(encoding="utf-8")
skills = json.loads((CALC / "gamedata" / "1.0" / "skills.json").read_text(encoding="utf-8"))

by_game_id = {}
for gem in skills["gems"].values():
    by_game_id.setdefault(gem.get("game_id"), []).append(gem)

rows, missing, main, off = [], [], None, None
for line in text.splitlines():
    if m := re.match(r'^\t\["(.+)"\] = \{', line):
        main = m.group(1)
    elif m := re.match(r'^\t\t\["(.+)"\] = \{', line):
        off = m.group(1)
        rows.append((main, off, []))
    elif m := re.match(r'^\t\t\t"(.+)",', line):
        gems = by_game_id.get(m.group(1), [])
        if len(gems) != 1:
            # O PoB pega `variants[next(variants)]`; com mais de uma variante a escolha não é determinada aqui.
            missing.append((main, off, m.group(1), len(gems)))
            continue
        rows[-1][2].append((gems[0]["granted_effect_id"], gems[0]["name"], gems[0]["natural_max_level"]))

count = len(re.findall(r'^\t\t\t"', text, flags=re.M))
got = sum(len(r[2]) for r in rows) + len(missing)
if count != got:
    raise SystemExit(f"contagem não bate: {count} linhas de gem no .lua, {got} lidas")

out = [
    "//! GERADO por `calc/tools/trigger/export_default_attacks.py`: não editar à mão.",
    f"//! Fonte: `Data/CharacterMeleeSkills.lua` do {src.parent.name} e `gamedata/1.0/skills.json`.",
    "//! Classe da mão principal, classe da mão secundária (`Any` = qualquer) e as skills padrão do par:",
    "//! (id do efeito, nome da gem, `naturalMaxLevel`). É a tabela de `itemLib.getDefaultSkills` do PoB.",
    "pub(crate) const DEFAULT_SKILLS: &[(&str, &str, &[(&str, &str, u32)])] = &[",
]
for main, off, gems in rows:
    inner = ", ".join(f'("{e}", "{n}", {lvl})' for e, n, lvl in gems)
    out.append(f'    ("{main}", "{off}", &[{inner}]),')
out.append("];")
out.append("")
out.append("// Ids de gem da tabela do PoB sem gem nos dados (em `Modules/Data.lua` o `gemByGameId` devolve `false` e o")
out.append("// PoB não cria o ataque padrão; aqui a lista do par fica sem a skill):")
for main, off, gid, n in missing:
    out.append(f"// {main} / {off}: {gid}")
(CALC / "crates" / "calc-offence" / "src" / "trigger_default.rs").write_text("\n".join(out) + "\n", encoding="utf-8")
print(f"{len(rows)} pares, {got - len(missing)} skills, {len(missing)} sem gem única: {missing}")
