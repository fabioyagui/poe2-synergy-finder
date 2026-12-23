-- Lê Data/ModCache.lua do PoB e escreve JSON em stdout: {"linha": [mods|null, resto|null]}.
-- Uso: luajit dump_modcache.lua <pasta src do PoB>
local src = arg[1]
local cache = dofile(src .. "/Data/ModCache.lua")

local function esc(s)
	return '"' .. s:gsub('[%c"\\]', function(c)
		if c == '"' then return '\\"' elseif c == '\\' then return '\\\\' elseif c == '\n' then return '\\n'
		else return string.format('\\u%04x', c:byte()) end
	end) .. '"'
end

local enc
enc = function(v, out)
	local t = type(v)
	if t == "nil" then out[#out + 1] = "null"
	elseif t == "boolean" then out[#out + 1] = v and "true" or "false"
	elseif t == "number" then
		if v ~= v or v == math.huge or v == -math.huge then out[#out + 1] = esc(tostring(v))
		elseif v == math.floor(v) and math.abs(v) < 1e15 then out[#out + 1] = string.format("%.0f", v)
		else out[#out + 1] = string.format("%.14g", v) end
	elseif t == "string" then out[#out + 1] = esc(v)
	elseif t == "table" then
		local n, count = #v, 0
		for _ in pairs(v) do count = count + 1 end
		if count == n and n > 0 then
			out[#out + 1] = "["
			for i = 1, n do
				if i > 1 then out[#out + 1] = "," end
				enc(v[i], out)
			end
			out[#out + 1] = "]"
		else
			-- Tabela mista (um mod: tags em [1..n] e campos por nome): as tags vão para "_tags".
			out[#out + 1] = "{"
			local first = true
			if n > 0 then
				out[#out + 1] = '"_tags":['
				for i = 1, n do
					if i > 1 then out[#out + 1] = "," end
					enc(v[i], out)
				end
				out[#out + 1] = "]"
				first = false
			end
			local keys = {}
			for k in pairs(v) do
				if not (type(k) == "number" and k >= 1 and k <= n and k == math.floor(k)) then keys[#keys + 1] = k end
			end
			table.sort(keys, function(a, b) return tostring(a) < tostring(b) end)
			for _, k in ipairs(keys) do
				if not first then out[#out + 1] = "," end
				first = false
				out[#out + 1] = esc(tostring(k)) .. ":"
				enc(v[k], out)
			end
			out[#out + 1] = "}"
		end
	else out[#out + 1] = esc("<" .. t .. ">") end
end

io.stdout:setvbuf("full")
io.write("{")
local first = true
for line, entry in pairs(cache) do
	local out = {}
	enc(line, out)
	out[#out + 1] = ":["
	if entry[1] == nil then out[#out + 1] = "null" else
		out[#out + 1] = "["
		for i, mod in ipairs(entry[1]) do
			if i > 1 then out[#out + 1] = "," end
			enc(mod, out)
		end
		out[#out + 1] = "]"
	end
	out[#out + 1] = ","
	enc(entry[2], out)
	out[#out + 1] = "]"
	io.write(first and "" or ",\n", table.concat(out))
	first = false
end
io.write("}\n")
