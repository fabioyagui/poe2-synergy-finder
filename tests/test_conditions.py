import re

from src.lab import conditions as C

MODPARSER = '''
local modFlagList = {
	["while shapeshifted"] = { tag = { type = "Condition", var = "Shapeshifted" } },
}
local preFlagList = {
	["^enemies you've hit recently have "] = function(cond)
		return { playerTag = { type = "Condition", var = "HitRecently" }, applyToEnemy = true }
	end,
	["^enemies (%a+) by you take "] = function(cond)
		return { tag = { type = "Condition", var = cond:gsub("^%a", string.upper) }, applyToEnemy = true }
	end,
}
local modTagList = {
	["wh[ie][ln]e? y?o?u?%s?a?r?e?%s?on low life"] = { tag = { type = "Condition", var = "LowLife" } },
	["wh[ie][ln]e? y?o?u?%s?a?r?e?%s?not on low life"] = { tag = { type = "Condition", var = "LowLife", neg = true } },
	["against enemies on low life"] = { tag = { type = "ActorCondition", actor = "enemy", var = "LowLife" } },
	["while wielding an axe"] = { tag = { type = "Condition", var = "UsingAxe" } },
}
'''

CONFIG = '''
	{ var = "conditionLowLife", type = "check", label = "Are you always on Low ^xE05030Life?", ifCond = "LowLife", apply = function(val, modList, enemyModList)
		modList:NewMod("Condition:LowLife", "FLAG", true, "Config")
	end },
	{ var = "conditionHitSpellRecently", type = "check", label = "Have you Hit with a Spell Recently?", apply = function(val, modList, enemyModList)
		modList:NewMod("Condition:HitSpellRecently", "FLAG", true, "Config")
		modList:NewMod("Condition:HitRecently", "FLAG", true, "Config")
	end },
	{ var = "conditionHitRecently", type = "check", label = "Have you Hit Recently?", apply = function(val, modList, enemyModList)
		modList:NewMod("Condition:HitRecently", "FLAG", true, "Config")
	end },
	{ var = "conditionEnemyLowLife", type = "check", label = "Is the enemy on Low Life?", apply = function(val, modList, enemyModList)
		enemyModList:NewMod("Condition:LowLife", "FLAG", true, "Config")
	end },
	{ var = "minionsConditionFullLife", type = "check", label = "Are your Minions always on Full Life?", apply = function(val, modList, enemyModList)
		modList:NewMod("MinionModifier", "LIST", { mod = modLib.createMod("Condition:FullLife", "FLAG", true, "Config") }, "Config")
	end },
	{ var = "multiplierRage", type = "count", label = "Rage:", apply = function(val, modList, enemyModList)
		modList:NewMod("Condition:Rage", "FLAG", true, "Config")
	end },
'''


def test_lua_pattern_to_regex():
    rx = re.compile(C.lua_to_regex("wh[ie][ln]e? y?o?u?%s?a?r?e?%s?on low life"))
    assert rx.search("10% increased damage while on low life")
    assert rx.search("while you are on low life, gain onslaught")
    assert re.compile(C.lua_to_regex("(%d+)%% more")).search("40% more damage")
    anchored = re.compile(C.lua_to_regex("^enemies you curse "))
    assert anchored.search("enemies you curse take 10% increased damage")
    assert anchored.search("you gain power, enemies you curse take more")
    assert not anchored.search("all enemies you curse")


def test_parse_phrases_actors_and_dynamic_skip():
    rows = C.parse_phrases(MODPARSER)
    by = {(r["ator"], r["var"]) for r in rows}
    assert ("self", "Shapeshifted") in by  # modFlagList também tem condição
    assert ("self", "LowLife") in by and ("enemy", "LowLife") in by
    assert ("self", "HitRecently") in by  # playerTag é do jogador, mesmo com applyToEnemy
    assert not any("gsub" in r["var"] for r in rows)  # frase gerada por captura fica de fora
    assert any(r["neg"] for r in rows if r["var"] == "LowLife")


def test_parse_config_actor_and_only_checkboxes():
    cfg = C.parse_config(CONFIG)
    assert [o["var"] for o in cfg[("self", "LowLife")]] == ["conditionLowLife"]
    assert cfg[("self", "LowLife")][0]["label"] == "Are you always on Low Life?"  # cor do PoB removida
    assert [o["var"] for o in cfg[("enemy", "LowLife")]] == ["conditionEnemyLowLife"]
    assert cfg[("minion", "FullLife")][0]["var"] == "minionsConditionFullLife"
    assert ("self", "Rage") not in cfg  # opção de contagem não é condição de caixa
    hit = {"ator": "self", "var": "HitRecently", "config": cfg[("self", "HitRecently")]}
    assert C.config_values(hit) == {"conditionHitRecently": True}  # não a variante de spell que também liga


def test_kind_label_and_resource():
    assert C.kind_of("UsingAxe") == "equipamento"
    assert C.kind_of("FireHasDamage") == "técnica"
    assert C.kind_of("LowLife") == "estado"
    assert C.label_of("self", "HitRecently") == "Hit Recently"
    assert C.label_of("enemy", "LowLife") == "Enemy Low Life"
    assert C.label_of("enemy", "EnemyInPresence") == "Enemy In Presence"
    res = {"ignite", "freeze", "low life", "shapeshift"}
    assert C.resource_for({"var": "Ignited"}, res) == "ignite"
    assert C.resource_for({"var": "Frozen"}, res) == "freeze"
    assert C.resource_for({"var": "LowLife"}, res) == "low life"
    assert C.resource_for({"var": "Shapeshifted"}, res) == "shapeshift"
    assert C.resource_for({"var": "Moving"}, res) is None


def test_text_clauses_skip_pob_and_skill_scope():
    items = {
        "a": {"textos": ["20% increased Stun Threshold while Parrying"]},
        "b": {"textos": ["30% increased Damage while on Low Life"]},
        "c": {"textos": ["Gain 10% more Damage while active"]},
        "d": {"textos": ["Supported skills deal 10% more Damage while the supported skill is active"]},
    }
    pob_rx = [re.compile(C.lua_to_regex("wh[ie][ln]e? y?o?u?%s?a?r?e?%s?on low life"))]
    out = C.text_clauses(items, pob_rx)
    assert out == {"while parrying": ["a"]}
