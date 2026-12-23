-- Despeja em JSON os dados do PoB (Data/*.lua), executando os próprios arquivos com o LuaJIT do PoB.
-- Uso (cwd = pasta src do PoB): luajit dump.lua <skills|items|minions|texts> <arquivo de saída> [lista de escopos]
-- Carrega só Data/Global.lua e os arquivos de dados, com os mesmos argumentos que Modules/Data.lua passa
-- (makeSkillMod, makeFlagMod, makeSkillDataMod). Não interpreta nada: quem dá forma é o Python (pob_dump.py).
--
-- Convenções do JSON cru:
--   tabela vazia ou sequência 1..n -> lista; qualquer outra -> objeto (chaves numéricas viram texto "1", "2").
--   função -> {"__fn": true}; número não finito -> {"__num": "inf" | "-inf" | "nan"}.
--   SkillType.X vale o próprio nome "X" (em vez do número), para as chaves de skillTypes saírem legíveis.
local what, outPath = arg[1], arg[2]
if not what or not outPath then
	io.stderr:write("uso: luajit dump.lua <skills|items|minions|texts> <saida.json> [escopos.txt]\n")
	os.exit(2)
end

-- O mínimo que Data/Global.lua usa de Modules/Common.lua.
function copyTable(tbl, noRecurse)
	local out = {}
	for k, v in pairs(tbl) do
		if not noRecurse and type(v) == "table" then
			out[k] = copyTable(v)
		else
			out[k] = v
		end
	end
	return out
end

function LoadModule(name, ...)
	local path = name:gsub("%.lua$", "") .. ".lua"
	local chunk, err = loadfile(path)
	if not chunk then
		error("LoadModule: " .. tostring(err))
	end
	return chunk(...)
end

LoadModule("Data/Global")

-- Nomes das flags, na ordem do valor, para o Python decodificar flags/keywordFlags.
local function flagTable(tbl)
	local out = {}
	for name, value in pairs(tbl) do
		out[#out + 1] = { name = name, value = value }
	end
	table.sort(out, function(a, b) if a.value ~= b.value then return a.value < b.value end return a.name < b.name end)
	return out
end
local skillTypeIds = {}
for name, value in pairs(SkillType) do
	skillTypeIds[name] = value
end
for name in pairs(skillTypeIds) do
	SkillType[name] = name
end

-- Global usado por um arquivo de dados e que não existe aqui tem de aparecer como erro, não como nil calado.
setmetatable(_G, { __index = function(_, key) error("global não definido no dump: " .. tostring(key), 2) end })

-- Iguais aos de Modules/Data.lua.
local function makeSkillMod(modName, modType, modVal, flags, keywordFlags, ...)
	return { name = modName, type = modType, value = modVal, flags = flags or 0, keywordFlags = keywordFlags or 0, ... }
end
local function makeFlagMod(modName, ...)
	return makeSkillMod(modName, "FLAG", true, 0, 0, ...)
end
local function makeSkillDataMod(dataKey, dataValue, ...)
	return makeSkillMod("SkillData", "LIST", { key = dataKey, value = dataValue }, 0, 0, ...)
end

---------------------------------------------------------------------------------------------------
-- JSON
local buf, n = {}, 0
local function put(s)
	n = n + 1
	buf[n] = s
end
local escapes = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }
local function str(s)
	return '"' .. s:gsub('[%c"\\]', function(c) return escapes[c] or string.format("\\u%04x", c:byte()) end) .. '"'
end
local function num(v)
	if v ~= v then return '{"__num":"nan"}' end
	if v == math.huge then return '{"__num":"inf"}' end
	if v == -math.huge then return '{"__num":"-inf"}' end
	if v == math.floor(v) and math.abs(v) < 2 ^ 53 then return string.format("%.0f", v) end
	return string.format("%.14g", v)
end
local function keyLess(a, b)
	local ta, tb = type(a), type(b)
	if ta ~= tb then return ta == "number" end
	return a < b
end
local seen = {}
local function encode(v)
	local t = type(v)
	if t == "table" then
		if seen[v] then error("tabela cíclica") end
		seen[v] = true
		local count = 0
		for _ in pairs(v) do count = count + 1 end
		if count == #v then
			put("[")
			for i = 1, count do
				if i > 1 then put(",") end
				encode(v[i])
			end
			put("]")
		else
			local keys = {}
			for k in pairs(v) do
				local tk = type(k)
				if tk ~= "number" and tk ~= "string" then error("chave de tipo " .. tk) end
				keys[#keys + 1] = k
			end
			table.sort(keys, keyLess)
			put("{")
			for i, k in ipairs(keys) do
				if i > 1 then put(",") end
				put(str(type(k) == "number" and num(k) or k))
				put(":")
				encode(v[k])
			end
			put("}")
		end
		seen[v] = nil
	elseif t == "string" then
		put(str(v))
	elseif t == "number" then
		put(num(v))
	elseif t == "boolean" then
		put(v and "true" or "false")
	elseif t == "function" then
		put('{"__fn":true}')
	elseif t == "nil" then
		put("null")
	else
		error("valor de tipo " .. t)
	end
end

---------------------------------------------------------------------------------------------------
local out = { flags = { ModFlag = flagTable(ModFlag), KeywordFlag = flagTable(KeywordFlag) } }

-- Carrega um arquivo e guarda as chaves novas que ele criou em `into`, com o arquivo de origem de cada uma.
local function loadInto(into, origin, file, ...)
	local before = {}
	for k in pairs(into) do before[k] = true end
	LoadModule(file)(into, ...)
	local fresh = 0
	for k in pairs(into) do
		if not before[k] then
			origin[k] = file .. ".lua"
			fresh = fresh + 1
		end
	end
	return fresh
end

if what == "skills" then
	-- Mesma lista e mesma ordem de Modules/Data.lua (skillTypes).
	local files = { "act_str", "act_dex", "act_int", "other", "minion", "spectre", "sup_str", "sup_dex", "sup_int" }
	local skills, origin, counts = {}, {}, {}
	for _, f in ipairs(files) do
		counts["Data/Skills/" .. f .. ".lua"] = loadInto(skills, origin, "Data/Skills/" .. f, makeSkillMod, makeFlagMod, makeSkillDataMod)
	end
	out.skills, out.origin, out.counts = skills, origin, counts
	out.skillTypeIds = skillTypeIds
	out.gems = LoadModule("Data/Gems")
	out.skillStatMap = LoadModule("Data/SkillStatMap")(makeSkillMod, makeFlagMod, makeSkillDataMod)
	out.characterMeleeSkills = LoadModule("Data/CharacterMeleeSkills")
	out.costs = LoadModule("Data/Costs")
	out.gameConstants = LoadModule("Data/Misc").gameConstants
elseif what == "items" then
	-- Mesma lista de Modules/Data.lua (itemTypes).
	local files = { "axe", "bow", "claw", "coin", "crossbow", "dagger", "fishing", "flail", "focus", "mace", "spear",
		"staff", "sceptre", "sword", "talisman", "wand", "body", "gloves", "helmet", "boots", "shield", "quiver",
		"amulet", "ring", "belt", "jewel", "flask", "incursionlimb", "traptool" }
	local bases, origin, counts = {}, {}, {}
	for _, f in ipairs(files) do
		counts["Data/Bases/" .. f .. ".lua"] = loadInto(bases, origin, "Data/Bases/" .. f)
	end
	out.bases, out.origin, out.counts = bases, origin, counts
	-- Mesmas chaves de data.itemMods em Modules/Data.lua.
	out.mods = {
		Item = LoadModule("Data/ModItem"),
		Flask = LoadModule("Data/ModFlask"),
		Charm = LoadModule("Data/ModCharm"),
		["Prospero's Coin"] = LoadModule("Data/ModAssassinCoin"),
		IncursionLimb = LoadModule("Data/ModIncursionLimb"),
		Jewel = LoadModule("Data/ModJewel"),
		Corruption = LoadModule("Data/ModCorrupted"),
		Runes = LoadModule("Data/ModRunes"),
		Exclusive = LoadModule("Data/ModItemExclusive"),
		Desecrated = LoadModule("Data/ModVeiled"),
		Bloodmarked = LoadModule("Data/ModBloodmarked"),
	}
	out.modFiles = { Item = "Data/ModItem.lua", Flask = "Data/ModFlask.lua", Charm = "Data/ModCharm.lua",
		["Prospero's Coin"] = "Data/ModAssassinCoin.lua", IncursionLimb = "Data/ModIncursionLimb.lua",
		Jewel = "Data/ModJewel.lua", Corruption = "Data/ModCorrupted.lua", Runes = "Data/ModRunes.lua",
		Exclusive = "Data/ModItemExclusive.lua", Desecrated = "Data/ModVeiled.lua", Bloodmarked = "Data/ModBloodmarked.lua" }
	out.renamedBases = LoadModule("Data/RenamedBases_1_0")
elseif what == "minions" then
	out.minions = LoadModule("Data/Minions")(makeSkillMod, makeFlagMod)
	out.spectres = LoadModule("Data/Spectres")(makeSkillMod, makeFlagMod)
	out.misc = LoadModule("Data/Misc")
elseif what == "texts" then
	-- arg[3]: arquivo com um nome de escopo (statDescriptionScope) por linha. Segue a cadeia `parent`,
	-- como Modules/StatDescriber.lua (getScope).
	local scopes, files, pending = {}, {}, {}
	for line in io.lines(arg[3]) do
		if line ~= "" then pending[#pending + 1] = line end
	end
	while #pending > 0 do
		local name = table.remove(pending)
		if not scopes[name] then
			local file = "Data/StatDescriptions/Specific_Skill_Stat_Descriptions/" .. name
			local probe = io.open(file .. ".lua", "rb")
			if probe then probe:close() else file = "Data/StatDescriptions/" .. name end
			local scope = LoadModule(file)
			scopes[name], files[name] = scope, file .. ".lua"
			if scope.parent then pending[#pending + 1] = scope.parent end
		end
	end
	out.scopes, out.files = scopes, files
else
	error("não sei despejar: " .. tostring(what))
end

encode(out)
local f = assert(io.open(outPath, "wb"))
f:write(table.concat(buf))
f:close()
