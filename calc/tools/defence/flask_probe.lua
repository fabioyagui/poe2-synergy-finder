-- Sonda de frascos: sobe o PoB sem janela, abre um XML e devolve, para cada frasco equipado, as linhas do bloco
-- "Effective flask stats" do tooltip do PoB (`Classes/ItemsTab.lua`, `AddItemTooltip`), mais campos pedidos da saída
-- principal e da aba Calcs (`calcsOutput`: é onde o PoB escreve `FlaskEffect`, `LifeFlaskChargeGen`...).
-- Uso: luajit flask_probe.lua <pedido.json> <resposta.json>
--   pedido: {"xml": "<caminho>", "outputs": ["LifeRecovery", ...]}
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
local response = { flasks = {}, main = {}, calcs = {} }
local function scalar(v) return type(v) == 'number' or type(v) == 'boolean' or type(v) == 'string' end
for _, name in ipairs(request.outputs or {}) do
	local m = build.calcsTab.mainOutput and build.calcsTab.mainOutput[name]
	if scalar(m) and m == m and m ~= math.huge and m ~= -math.huge then response.main[name] = m end
	local c = build.calcsTab.calcsOutput and build.calcsTab.calcsOutput[name]
	if scalar(c) and c == c and c ~= math.huge and c ~= -math.huge then response.calcs[name] = c end
end
local itemsTab = build.itemsTab
itemsTab.showStatDifferences = true
for _, slotName in ipairs({ 'Flask 1', 'Flask 2' }) do
	local slot = itemsTab.slots[slotName]
	local item = slot and itemsTab.items[slot.selItemId]
	if item then
		local lines = {}
		-- Tooltip de mentira: guarda o texto de `AddLine` e aceita qualquer outro método.
		-- (métodos do Tooltip começam por maiúscula; campos, por minúscula)
		local tooltip = setmetatable({ childTooltips = {} }, { __index = function(_, key)
			if type(key) ~= 'string' or not key:match('^%u') then return nil end
			return function(_, _, text)
				if key == 'AddLine' and type(text) == 'string' then lines[#lines + 1] = text end
			end
		end })
		local ok, err = pcall(function() itemsTab:AddItemTooltip(tooltip, item, slot) end)
		local stats, on = {}, false
		for _, line in ipairs(lines) do
			local plain = line:gsub('%^x%x%x%x%x%x%x', ''):gsub('%^%d', '')
			if plain:find('Effective flask stats:', 1, true) then
				on = true
			elseif on then
				if plain:find('this flask will give you', 1, true) then break end
				stats[#stats + 1] = plain
			end
		end
		local data = {}
		for k, v in pairs(item.flaskData or {}) do if scalar(v) then data[k] = v end end
		response.flasks[slotName] = { name = item.name, lines = stats, flaskData = data, error = (not ok) and tostring(err) or nil,
			active = build.calcsTab.mainEnv.flasks[item] and true or false }
	end
end
local out = assert(io.open(response_path, 'wb'))
out:write(dkjson.encode(response))
out:close()
