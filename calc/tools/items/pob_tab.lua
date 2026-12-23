-- Sonda de build: sobe o PoB sem janela, abre um XML e devolve, para cada nome de modificador pedido, as linhas de
-- `modDB:Tabulate` (tipo, valor avaliado, fonte, tags) do jogador ou do inimigo, e as saídas pedidas.
-- Uso: luajit pob_tab.lua <pedido.json> <resposta.json>
--   pedido: {"xml": "<caminho>", "stats": ["Armour", ...], "outputs": ["Armour", ...], "slot": "Body Armour"?, "actor": "player"|"enemy"|"minion"}
-- Só leitura: nada do PoB é alterado.
local request_path, response_path = arg[1], arg[2]
do
	local stderr = io.stderr
	print = function(...)
		local parts = {}
		for i = 1, select('#', ...) do parts[i] = tostring((select(i, ...))) end
		stderr:write(table.concat(parts, '\t') .. '\n')
	end
end
if type(_G.utf8) ~= 'table' then
	local ok, mod = pcall(require, 'utf8')
	if ok and type(mod) == 'table' then _G.utf8 = mod end
end
dofile('HeadlessWrapper.lua')
local dkjson = require('dkjson')
local f = assert(io.open(request_path, 'rb'))
local request = dkjson.decode(f:read('*a'))
f:close()
local x = assert(io.open(request.xml, 'rb'))
local xml = x:read('*a')
x:close()
loadBuildFromXML(xml, 'sonda')
runCallback('OnFrame')
local env = build.calcsTab.mainEnv
local actor = env.player
if request.actor == 'enemy' then actor = env.enemy elseif request.actor == 'minion' then actor = env.minion end
local cfg = request.slot and { slotName = request.slot } or nil
if request.skill then cfg = actor.mainSkill and actor.mainSkill.skillCfg end
local function tags(mod)
	local out = {}
	for i = 1, #mod do
		local parts = {}
		for k, v in pairs(mod[i]) do
			if type(v) == 'table' then
				local items = {}
				for _, y in ipairs(v) do items[#items + 1] = tostring(y) end
				v = '[' .. table.concat(items, ',') .. ']'
			end
			parts[#parts + 1] = tostring(k) .. '=' .. tostring(v)
		end
		table.sort(parts)
		out[#out + 1] = table.concat(parts, ' ')
	end
	return out
end
local response = { stats = {}, outputs = {} }
for _, name in ipairs(request.stats or {}) do
	local rows = {}
	for _, kind in ipairs({ 'BASE', 'INC', 'MORE', 'FLAG', 'OVERRIDE', 'MAX', 'LIST' }) do
		local ok, tab = pcall(function() return actor.modDB:Tabulate(kind, cfg, name) end)
		if ok and type(tab) == 'table' then
			for _, row in ipairs(tab) do
				local v = row.value
				if type(v) == 'table' then v = '<tabela>' end
				rows[#rows + 1] = { kind = kind, value = v, raw = type(row.mod.value) ~= 'table' and row.mod.value or '<tabela>', source = row.mod.source, flags = row.mod.flags, keywordFlags = row.mod.keywordFlags, tags = tags(row.mod) }
			end
		end
	end
	response.stats[name] = rows
end
for _, name in ipairs(request.outputs or {}) do
	local v = actor.output[name]
	if type(v) == 'number' or type(v) == 'boolean' or type(v) == 'string' then response.outputs[name] = v end
end
if request.conditions then
	local list = {}
	for k, v in pairs(actor.modDB.conditions) do if v then list[#list + 1] = k end end
	table.sort(list)
	response.conditions = list
	local mult = {}
	for k, v in pairs(actor.modDB.multipliers) do mult[k] = v end
	response.multipliers = mult
end
if request.skills then
	local list = {}
	for _, s in ipairs(env.player.activeSkillList) do
		list[#list + 1] = { name = s.activeEffect.grantedEffect.name, level = s.activeEffect.level, quality = s.activeEffect.quality, slot = s.slotName, main = (s == env.player.mainSkill) }
	end
	response.skills = list
end
local o = assert(io.open(response_path, 'wb'))
o:write(dkjson.encode(response))
o:close()
os.exit(0)
