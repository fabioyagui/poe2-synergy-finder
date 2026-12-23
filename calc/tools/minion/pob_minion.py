"""O que o `oracle/parity.py` precisa pôr no PoB para um caso de minion e que o laboratório do Finder não tem ação:
a escolha de minion da gem (`skillMinion`), a skill do minion que é medida (`skillMinionSkill`), a contagem da gem
(`count`) e a biblioteca de espectros e de feras da build (`<Spectre id>` e `<BeastCompanion id>` em `<Build>`,
Modules/Build.lua). No PoB tudo isso mora no XML: a build montada é exportada, o XML é ajustado e carregado de novo.

Campos de `build` do motor tratados aqui (os mesmos que `calc-minion` lê):
  minions:  [{"group": 1, "gem": 1, "minion": "<id de minions.json>", "skill": 2, "count": 3}]
  spectres: ["<id>", ...]   beasts: ["<id>", ...]

As gems "Spectre: {0}" e "Companion: {0}" não são achadas pelo nome no laboratório: aqui ganham `gemId`, `skillId` e
`variantId` (Data/Gems.lua).
"""
from __future__ import annotations

import re

NAMED = {
    "Spectre: {0}": ("Metadata/Items/Gems/SkillGemSummonSpectre", "SummonSpectrePlayer", "SummonSpectre"),
    "Companion: {0}": ("Metadata/Items/Gems/SkillGemSummonBeast", "SummonBeastPlayer", "SummonBeast"),
}


def wanted(build: dict) -> bool:
    named = any(g.get("name") in NAMED for grp in build.get("skills", []) for g in grp.get("gems", []))
    return bool(build.get("minions") or build.get("spectres") or build.get("beasts") or named)


def set_attr(tag: str, name: str, value) -> str:
    tag = re.sub(rf'\s{name}="[^"]*"', "", tag)
    return re.sub(r"\s*/>$", f' {name}="{value}"/>', tag)


def patch_xml(xml: str, build: dict, groups: list[int]) -> str:
    """`groups[i]` = posição (base 1) no XML do grupo `i + 1` da build (o PoB pode criar grupos antes dos da build)."""
    skills = list(re.finditer(r"<Skill\b[^>]*>.*?</Skill>", xml, re.S))
    edits: dict[int, str] = {}

    def gem_edit(group: int, gem: int, fn) -> None:
        if not 1 <= group <= len(groups) or not 1 <= groups[group - 1] <= len(skills):
            raise SystemExit(f"pob_minion: grupo {group} não está no XML")
        pos = groups[group - 1] - 1
        body = edits.get(pos, skills[pos].group(0))
        gems = list(re.finditer(r"<Gem\b[^>]*/>", body))
        if not 1 <= gem <= len(gems):
            raise SystemExit(f"pob_minion: gem {gem} do grupo {group} não está no XML")
        g = gems[gem - 1]
        edits[pos] = body[:g.start()] + fn(g.group(0)) + body[g.end():]

    for gi, grp in enumerate(build.get("skills", []), 1):
        for ni, g in enumerate(grp.get("gems", []), 1):
            if g.get("name") in NAMED:
                gem_id, skill_id, variant = NAMED[g["name"]]
                gem_edit(gi, ni, lambda t: set_attr(set_attr(set_attr(t, "gemId", gem_id), "skillId", skill_id), "variantId", variant))
    for c in build.get("minions", []):
        def fn(tag: str, c=c) -> str:
            if c.get("minion"):
                tag = set_attr(set_attr(tag, "skillMinion", c["minion"]), "skillMinionCalcs", c["minion"])
            if c.get("skill"):
                tag = set_attr(set_attr(tag, "skillMinionSkill", c["skill"]), "skillMinionSkillCalcs", c["skill"])
            if c.get("count"):
                tag = set_attr(tag, "count", c["count"])
            return tag
        gem_edit(c["group"], c.get("gem", 1), fn)
    for pos in sorted(edits, reverse=True):
        m = skills[pos]
        xml = xml[:m.start()] + edits[pos] + xml[m.end():]
    library = "".join(f'<Spectre id="{i}"/>' for i in build.get("spectres", [])) + "".join(f'<BeastCompanion id="{i}"/>' for i in build.get("beasts", []))
    if library:
        xml, n = re.subn(r"(<Build\b[^>]*[^/])>", lambda m: m.group(1) + ">" + library, xml, count=1)
        if not n:
            xml, n = re.subn(r"<Build\b([^>]*)/>", lambda m: f"<Build{m.group(1)}>{library}</Build>", xml, count=1)
        if not n:
            raise SystemExit("pob_minion: <Build> não encontrado no XML")
    return xml


def apply(lab, build: dict, groups: list[int]) -> None:
    if wanted(build):
        lab.load_xml(patch_xml(lab.export_xml(), build, groups), "parity")
