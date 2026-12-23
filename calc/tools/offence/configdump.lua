-- Despeja o que cada opção de Modules/ConfigOptions.lua faz (parte Ataque): executa o `apply` de cada opção com um
-- ModList que só anota os NewMod, em três valores de amostra (opções numéricas) ou em cada valor da lista.
-- Uso (cwd = pasta src do PoB): luajit configdump.lua <saida.json>
-- O que o `apply` lê de `data`, `build` ou de outras tabelas vira um valor "opaco": o mod sai com "opaque": true e o
-- motor não o aplica. Nada é interpretado aqui: quem dá forma é o Python (export_skillstatmap.py).
local outPath = arg[1]

function copyTable(tbl, noRecurse)
	local out = {}
	for k, v in pairs(tbl) do
		if not noRecurse and type(v) == "table" then out[k] = copyTable(v) else out[k] = v end
	end
	return out
end
function LoadModule(name, ...)
	local chunk, err = loadfile(name:gsub("%.lua$", "") .. ".lua")
	if not chunk then error("LoadModule: " .. tostring(err)) end
	return chunk(...)
end
LoadModule("Data/Global")
local flagNames = { ModFlag = {}, KeywordFlag = {} }
for name, value in pairs(ModFlag) do flagNames.ModFlag[#flagNames.ModFlag + 1] = { name = name, value = value } end
for name, value in pairs(KeywordFlag) do flagNames.KeywordFlag[#flagNames.KeywordFlag + 1] = { name = name, value = value } end
for name in pairs(copyTable(SkillType)) do SkillType[name] = name end

-- Valor opaco: qualquer coisa lida de fora da opção. Aceita índice, chamada e aritmética, e continua opaco.
local opaqueMeta = {}
local function opaque() return setmetatable({ __opaque = true }, opaqueMeta) end
opaqueMeta.__index = function() return opaque() end
opaqueMeta.__call = function() return opaque() end
for _, op in ipairs({ "__add", "__sub", "__mul", "__div", "__mod", "__pow", "__unm", "__concat" }) do
	opaqueMeta[op] = function() return opaque() end
end
opaqueMeta.__lt = function() return false end
opaqueMeta.__le = function() return false end
opaqueMeta.__eq = function() return false end
local function isOpaque(v) return type(v) == "table" and rawget(v, "__opaque") == true end
local realMin, realMax = math.min, math.max
local function anyOpaque(...) for i = 1, select("#", ...) do if isOpaque((select(i, ...))) then return true end end end
math.min = function(...) if anyOpaque(...) then return opaque() end return realMin(...) end
math.max = function(...) if anyOpaque(...) then return opaque() end return realMax(...) end
local realFloor, realCeil = math.floor, math.ceil
math.floor = function(v) if isOpaque(v) then return opaque() end return realFloor(v) end
math.ceil = function(v) if isOpaque(v) then return opaque() end return realCeil(v) end
setmetatable(_G, { __index = function(_, key) return opaque() end })

local settings = LoadModule("Modules/ConfigOptions")

local function recorder(list, target)
	local r = {}
	function r:NewMod(name, kind, value, source, ...)
		local m = { target = target, name = name, type = kind, value = value, flags = 0, keywordFlags = 0 }
		local tags, n = {}, 0
		for i = 1, select("#", ...) do
			local a = select(i, ...)
			if type(a) == "number" then
				if i == 1 then m.flags = a elseif i == 2 then m.keywordFlags = a end
			elseif type(a) == "table" then
				n = n + 1
				tags[n] = a
			end
		end
		m.tags = tags
		list[#list + 1] = m
	end
	r.AddMod = function(self, mod) list[#list + 1] = { target = target, opaque = true, name = "AddMod" } end
	return setmetatable(r, { __index = function() return function() return opaque() end end })
end

local function run(opt, val)
	local list = {}
	local ok, err = pcall(opt.apply, val, recorder(list, "player"), recorder(list, "enemy"), opaque())
	return list, (not ok) and tostring(err) or nil
end

-- JSON
local buf = {}
local function put(s) buf[#buf + 1] = s end
local function str(s) return '"' .. tostring(s):gsub('[%c"\\]', function(c) return string.format("\\u%04x", c:byte()) end) .. '"' end
local function enc(v)
	local t = type(v)
	if t == "nil" then put("null")
	elseif t == "boolean" then put(v and "true" or "false")
	elseif t == "number" then
		if v ~= v or v == math.huge or v == -math.huge then put("null") else put(string.format("%.14g", v)) end
	elseif t == "string" then put(str(v))
	elseif t == "table" then
		if isOpaque(v) then put('{"__opaque":true}') return end
		local n = #v
		local isList = n > 0 or next(v) == nil
		if isList then for k in pairs(v) do if type(k) ~= "number" then isList = false break end end end
		if isList then
			put("[")
			for i = 1, n do if i > 1 then put(",") end enc(v[i]) end
			put("]")
		else
			put("{")
			local first = true
			local keys = {}
			for k in pairs(v) do keys[#keys + 1] = tostring(k) end
			table.sort(keys)
			for _, k in ipairs(keys) do
				local x = v[k]
				if x == nil then x = v[tonumber(k)] end
				if type(x) ~= "function" then
					if not first then put(",") end
					first = false
					put(str(k)) put(":") enc(x)
				end
			end
			put("}")
		end
	else put("null") end
end

local out = { flags = flagNames, options = {} }
for _, opt in ipairs(settings) do
	if opt.var and opt.apply then
		local o = { var = opt.var, type = opt.type, runs = {} }
		if type(opt.defaultState) ~= "table" then o.defaultState = opt.defaultState end
		if type(opt.defaultPlaceholderState) == "number" then o.defaultPlaceholderState = opt.defaultPlaceholderState end
		local samples = {}
		if opt.type == "check" then samples = { true }
		elseif opt.type == "list" then
			for _, e in ipairs(opt.list or {}) do if not isOpaque(e) and e.val ~= nil and not isOpaque(e.val) then samples[#samples + 1] = e.val end end
		elseif opt.type == "count" or opt.type == "integer" or opt.type == "countAllowZero" or opt.type == "float" then
			samples = { 1, 2, 3, 1000000 }
		end
		for _, val in ipairs(samples) do
			local list, err = run(opt, val)
			o.runs[#o.runs + 1] = { val = val, mods = list, err = err }
		end
		out.options[#out.options + 1] = o
	end
end
enc(out)
local f = assert(io.open(outPath, "w"))
f:write(table.concat(buf))
f:close()
