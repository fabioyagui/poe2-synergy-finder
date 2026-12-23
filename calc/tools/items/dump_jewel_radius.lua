-- Raio das joias: sobe o PoB sem janela e grava o que `Classes/PassiveTree.lua` pré-calcula para cada socket de joia
-- (`socket.nodesInRadius`), em forma compacta: a tabela `data.jewelRadius` (com os quadrados que o PoB compara) e,
-- por socket, os nós dentro do maior raio com a distância ao quadrado. Quem lê refaz o teste do PoB:
--   innerSquared <= dist2 <= outerSquared.
-- Uso: luajit dump_jewel_radius.lua <versão da árvore, ex. 1_0> <resposta.json>
-- Só leitura: nada do PoB é alterado.
local tree_version, response_path = arg[1], arg[2]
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

local tree = main.tree[tree_version] or main:LoadTree(tree_version)
assert(tree, 'árvore não carregada: ' .. tostring(tree_version))

local function num(v)
	-- 17 dígitos: o double volta igual do JSON
	local s = string.format('%.17g', v)
	return s
end

local out = {}
local function w(s) out[#out + 1] = s end
w('{"tree_version":"' .. tree_version .. '","distance_multiplier":' .. num(data.gameConstants["PassiveTreeJewelDistanceMultiplier"]) .. ',"radii":[')
for i, r in ipairs(data.jewelRadius) do
	if i > 1 then w(',') end
	w(string.format('{"label":"%s","inner":%s,"outer":%s,"inner_squared":%s,"outer_squared":%s,"increased":%s}',
		r.label, num(r.inner), num(r.outer), num(r.innerSquared), num(r.outerSquared), r.increased and 'true' or 'false'))
end
w('],"upgrades":{')
do
	local first = true
	for pct, map in pairs(data.nonUniqueTimeLostJewelRadiusUpgrades) do
		if not first then w(',') end
		first = false
		w('"' .. tostring(pct) .. '":{')
		local keys = {}
		for k in pairs(map) do keys[#keys + 1] = k end
		table.sort(keys)
		for j, k in ipairs(keys) do
			if j > 1 then w(',') end
			w('"' .. tostring(k) .. '":' .. tostring(map[k]))
		end
		w('}')
	end
end
w('},"sockets":{')
local ids = {}
for nodeId in pairs(tree.sockets) do ids[#ids + 1] = nodeId end
table.sort(ids)
local sinister, no_radius = {}, {}
local first = true
for _, nodeId in ipairs(ids) do
	local socket = tree.sockets[nodeId]
	if socket.sinister then sinister[#sinister + 1] = nodeId end
	if not socket.nodesInRadius then
		no_radius[#no_radius + 1] = nodeId
	else
		-- A união de todos os raios, com a distância: cada nó aparece uma vez.
		local seen, rows = {}, {}
		for radiusIndex in ipairs(data.jewelRadius) do
			for id, node in pairs(socket.nodesInRadius[radiusIndex]) do
				if not seen[id] then
					seen[id] = true
					local vX, vY = node.x - socket.x, node.y - socket.y
					rows[#rows + 1] = { id, vX * vX + vY * vY }
				end
			end
		end
		table.sort(rows, function(a, b) return a[1] < b[1] end)
		if not first then w(',') end
		first = false
		w('"' .. tostring(nodeId) .. '":[')
		for j, row in ipairs(rows) do
			if j > 1 then w(',') end
			w('[' .. tostring(row[1]) .. ',' .. num(row[2]) .. ']')
		end
		w(']')
	end
end
w('},"sinister":[' .. table.concat(sinister, ',') .. '],"no_radius":[' .. table.concat(no_radius, ',') .. '],"node_types":{')
-- Tipo do PoB de cada nó que algum raio alcança (`node.type`, `isAttribute`, `ascendancyName`): é o que as funções
-- de raio do ModParser testam.
do
	local seen, rows = {}, {}
	for _, nodeId in ipairs(ids) do
		local socket = tree.sockets[nodeId]
		if socket.nodesInRadius then
			for radiusIndex in ipairs(data.jewelRadius) do
				for id, node in pairs(socket.nodesInRadius[radiusIndex]) do
					if not seen[id] then
						seen[id] = true
						local t = node.type
						if node.isAttribute then t = t .. ':attribute' end
						if node.ascendancyName then t = t .. ':ascendancy' end
						if node.isQuestReward then t = t .. ':quest' end
						rows[#rows + 1] = { id, t }
					end
				end
			end
		end
	end
	table.sort(rows, function(a, b) return a[1] < b[1] end)
	for j, row in ipairs(rows) do
		if j > 1 then w(',') end
		w('"' .. tostring(row[1]) .. '":"' .. row[2] .. '"')
	end
end
w('}}')
local o = assert(io.open(response_path, 'wb'))
o:write(table.concat(out))
o:close()
os.exit(0)
