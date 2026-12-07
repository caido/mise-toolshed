local M = {}

local function expected_hash(text, filename)
	local found = nil
	for line in string.gmatch(text or "", "[^\n]+") do
		local hash, name = string.match(line, "^(%x+)%s+%*?(%S+)%s*$")
		if name ~= nil then
			name = string.gsub(name, "\r$", "")
			hash = string.lower(hash)
		end
		if name == filename then
			if hash == nil or #hash ~= 64 then
				error("could not parse SHA-256")
			end
			if found ~= nil then
				error("SHA256SUMS has two hashes for " .. filename)
			end
			found = hash
		end
	end
	return found
end

local function sha256(path)
	local cmd = require("cmd")
	if RUNTIME.osType == "windows" then
		local out = cmd.exec('certutil -hashfile "%FILE%" SHA256', { env = { FILE = path } }) or ""
		for line in string.gmatch(string.gsub(out, "\r", ""), "[^\n]+") do
			local compact = string.lower(string.gsub(line, "%s+", ""))
			if #compact == 64 and string.match(compact, "^%x+$") ~= nil then
				return compact
			end
		end
		error("could not parse SHA-256")
	end
	local command = RUNTIME.osType == "darwin" and 'shasum -a 256 "$FILE"' or 'sha256sum "$FILE"'
	local hash = string.match(cmd.exec(command, { env = { FILE = path } }) or "", "^(%x+)")
	if hash == nil or #hash ~= 64 then
		error("could not parse SHA-256")
	end
	return string.lower(hash)
end

-- Windows cannot run an extensionless script. mise resolves PATHEXT and launches the .cmd.
local function write_windows_cmd(bin_dir, tool)
	if RUNTIME.osType ~= "windows" then
		return
	end
	local file = require("file")
	local shim = file.join_path(bin_dir, tool .. ".cmd")
	local handle, open_err = io.open(shim, "wb")
	if not handle then
		error("failed to write " .. shim .. ": " .. tostring(open_err))
	end
	handle:write('@echo off\r\nnode "%~dp0' .. tool .. '" %*\r\nexit /b %ERRORLEVEL%\r\n')
	handle:close()
end

function M.install(ctx, deps)
	local tool = ctx.tool
	if deps.is_known(tool) and not deps.is_released(tool) then
		error(tool .. " is not installable")
	end
	if not deps.is_released(tool) then
		error("unknown tool: " .. tostring(tool))
	end
	local install_path = ctx.install_path
	if install_path == nil or install_path == "" then
		error("install_path cannot be empty")
	end
	local download = ctx.download_path
	if download == nil or download == "" then
		error("download_path cannot be empty")
	end
	local version = ctx.version
	deps.assert_version(tool, version)
	local filename = tool .. ".mjs"
	local file = require("file")
	local http = require("http")
	local mirror = deps.mirror_of(ctx.options)
	local tag = tool .. "-v" .. version
	local asset_url
	local sums_url
	if mirror ~= nil then
		local dir = mirror .. "/" .. tool .. "/" .. version
		asset_url = dir .. "/" .. filename
		sums_url = dir .. "/SHA256SUMS"
	else
		local dir = deps.default_download .. "/" .. tag
		asset_url = dir .. "/" .. filename
		sums_url = dir .. "/SHA256SUMS"
	end
	local sums = http.get({ url = sums_url })
	if sums.status_code ~= 200 then
		error("no release for " .. tool .. " " .. version .. ": HTTP " .. tostring(sums.status_code))
	end
	local expected = expected_hash(sums.body, filename)
	if expected == nil then
		error("SHA256SUMS has no " .. filename .. " line for tag " .. tag)
	end
	local asset_path = file.join_path(download, filename)
	http.download_file({ url = asset_url }, asset_path)
	local hashed, actual = pcall(sha256, asset_path)
	if not hashed then
		os.remove(asset_path)
		error(actual)
	end
	if actual ~= expected then
		os.remove(asset_path)
		error(filename .. " checksum mismatch for tag " .. tag .. ": expected " .. expected .. " actual " .. actual)
	end
	local bin_dir = file.join_path(install_path, "bin")
	local dest = file.join_path(bin_dir, tool)
	file.move(asset_path, dest)
	-- The file module cannot set the executable bit, so the shebang would not run.
	if RUNTIME.osType ~= "windows" then
		local cmd = require("cmd")
		cmd.exec('chmod 755 "$FILE"', { env = { FILE = dest } })
	end
	write_windows_cmd(bin_dir, tool)
end

return M
