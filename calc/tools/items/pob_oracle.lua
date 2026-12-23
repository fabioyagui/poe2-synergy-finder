-- Oráculo de itens: sobe o PoB sem janela (HeadlessWrapper.lua do próprio PoB, cwd = src do PoB) e responde a um
-- pedido JSON com o que o PoB lê. Uso: luajit pob_oracle.lua <pedido.json> <resposta.json>
--   pedido: {"lines": ["+10 to Strength", ...], "items": [{"text": "...", "bonded": false}, ...]}
--   resposta: {"lines": {linha: [mods|null, resto|null]}, "items": [{base, type, quality, weaponData, armourData, mods, ...}]}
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

local function plain(v, depth)
	depth = depth or 0
	local t = type(v)
	if t == 'number' then
		if v ~= v or v == math.huge or v == -math.huge then return tostring(v) end
		return v
	elseif t == 'string' or t == 'boolean' then return v
	elseif t == 'table' then
		if depth > 8 then return '<fundo>' end
		local out, n = {}, #v
		local count = 0
		for _ in pairs(v) do count = count + 1 end
		if count == n and n > 0 then
			for i = 1, n do out[i] = plain(v[i], depth + 1) end
			return out
		end
		if n > 0 then
			out._tags = {}
			for i = 1, n do out._tags[i] = plain(v[i], depth + 1) end
		end
		for k, x in pairs(v) do
			if not (type(k) == 'number' and k >= 1 and k <= n) then
				local px = plain(x, depth + 1)
				if px ~= nil then out[tostring(k)] = px end
			end
		end
		if next(out) == nil then return setmetatable({}, { __jsontype = 'object' }) end
		return out
	end
	return nil
end

local function modlist(list)
	local out = setmetatable({}, { __jsontype = 'array' })
	for i, mod in ipairs(list or {}) do out[i] = plain(mod) end
	return out
end

local f = assert(io.open(request_path, 'rb'))
local request = dkjson.decode(f:read('*a'))
f:close()
local response = { lines = setmetatable({}, { __jsontype = 'object' }), items = setmetatable({}, { __jsontype = 'array' }) }
for _, line in ipairs(request.lines or {}) do
	local ok, list, extra = pcall(modLib.parseMod, line)
	if not ok then
		response.lines[line] = { error = tostring(list) }
	else
		response.lines[line] = { mods = list and modlist(list) or dkjson.null, extra = extra or dkjson.null }
	end
end
for i, req in ipairs(request.items or {}) do
	-- PoB 0.27: new('Item') e depois item:Item(texto) (o construtor não aceita mais argumentos)
	local ok, item = pcall(function() local it = new('Item'); it:Item(req.text); return it end)
	local out = { }
	if not ok then
		out.error = tostring(item)
	elseif not item.base then
		out.error = 'sem base'
	else
		if req.normalise then item:NormaliseQuality() end
		out.name, out.baseName, out.baseId, out.type, out.rarity = item.name, item.baseName, item.base.id, item.type, item.rarity
		out.quality, out.corrupted, out.spiritValue = item.quality, item.corrupted or false, item.spiritValue
		out.itemSocketCount, out.runes = item.itemSocketCount, item.runes
		out.requirements = plain(item.requirements)
		local slotNum = req.slotNum or 1
		local active = item:GetActiveModListForSlotNum(slotNum, req.bonded or false)
		out.mods = modlist(active)
		out.weaponData = item.weaponData and plain(item.weaponData[slotNum]) or nil
		out.armourData = item.armourData and plain(item.armourData) or nil
		out.lines = setmetatable({}, { __jsontype = 'array' })
		for _, key in ipairs({ 'enchantModLines', 'runeModLines', 'implicitModLines', 'explicitModLines' }) do
			for _, modLine in ipairs(item[key] or {}) do
				table.insert(out.lines, { kind = key, line = modLine.line, extra = modLine.extra or dkjson.null, bonded = modLine.bonded or false,
					range = modLine.range, n = #(modLine.modList or {}) })
			end
		end
	end
	response.items[i] = out
end
-- Parte Itens 4: `itemLib.applyRange` direto. Pedido: {"ranges": [{"line", "range", "scalar", "base"}]}.
if request.ranges then
	response.ranges = setmetatable({}, { __jsontype = 'array' })
	for i, req in ipairs(request.ranges) do
		local ok, line = pcall(itemLib.applyRange, req.line, req.range, req.scalar, req.base)
		response.ranges[i] = ok and { line = line, zero = itemLib.isZeroValueLine(line) and true or false } or { error = tostring(line) }
	end
end
if request.data then
	response.weaponTypeInfo = plain(data.weaponTypeInfo)
	response.unarmedWeaponData = {}
	for id, w in pairs(data.unarmedWeaponData) do response.unarmedWeaponData[tostring(id)] = plain(w) end
end
local o = assert(io.open(response_path, 'wb'))
o:write(dkjson.encode(response))
o:close()
os.exit(0)
