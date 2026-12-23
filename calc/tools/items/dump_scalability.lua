-- Escala das linhas de mod: sobe o PoB sem janela e grava `data.modScalability` (Data/ModScalability.lua),
-- `data.highPrecisionMods` e `data.defaultHighPrecision` (Modules/Data.lua), que `itemLib.applyRange`
-- (Modules/ItemTools.lua) consulta. Cada entrada de escala vira "1" ou "0" (isScalable) seguido de "|formato".
-- Uso: luajit dump_scalability.lua <resposta.json>
-- Só leitura: nada do PoB é alterado.
local response_path = arg[1]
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

local scal = {}
for key, list in pairs(data.modScalability) do
	local out = {}
	for i, entry in ipairs(list) do
		local s = entry.isScalable and '1' or '0'
		for _, format in ipairs(entry.formats or {}) do
			s = s .. '|' .. format
		end
		out[i] = s
	end
	scal[key] = setmetatable(out, { __jsontype = 'array' })
end
local high = {}
for name, types in pairs(data.highPrecisionMods) do
	for kind, precision in pairs(types) do
		high[name .. ':' .. kind] = precision
	end
end
local o = assert(io.open(response_path, 'wb'))
o:write(dkjson.encode({ scalability = scal, high_precision = high, default_high_precision = data.defaultHighPrecision }))
o:close()
os.exit(0)
