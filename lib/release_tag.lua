local M = {}

function M.is_tool_name(name)
	return type(name) == "string" and string.match(name, "^[a-z0-9][a-z0-9-]*$") ~= nil
end

function M.is_url_path_segment(version)
	if type(version) ~= "string" or version == "" then
		return false
	end
	return string.find(version, "/", 1, true) == nil
		and string.find(version, "\\", 1, true) == nil
		and string.find(version, "..", 1, true) == nil
		and string.find(version, "?", 1, true) == nil
		and string.find(version, "#", 1, true) == nil
end

local function is_numeric_ident(text)
	return text == "0" or string.match(text, "^[1-9]%d*$") ~= nil
end

local function is_prerelease_ident(text)
	if text == nil or text == "" or string.match(text, "^[0-9A-Za-z-]+$") == nil then
		return false
	end
	if string.match(text, "^%d+$") ~= nil then
		return is_numeric_ident(text)
	end
	return true
end

local function is_build_ident(text)
	return text ~= nil and text ~= "" and string.match(text, "^[0-9A-Za-z-]+$") ~= nil
end

local function is_dot_separated(text, ident)
	if text == nil or text == "" then
		return false
	end
	local from = 1
	while true do
		local dot = string.find(text, ".", from, true)
		local piece = dot == nil and string.sub(text, from) or string.sub(text, from, dot - 1)
		if not ident(piece) then
			return false
		end
		if dot == nil then
			return true
		end
		from = dot + 1
	end
end

-- Semver, including build metadata, is the version text after "<tool>-v".
local function is_semver(version)
	if type(version) ~= "string" or version == "" then
		return false
	end
	local core, rest = string.match(version, "^(%d+%.%d+%.%d+)(.*)$")
	if core == nil then
		return false
	end
	local major, minor, patch = string.match(core, "^(%d+)%.(%d+)%.(%d+)$")
	if not is_numeric_ident(major) or not is_numeric_ident(minor) or not is_numeric_ident(patch) then
		return false
	end
	if rest == "" then
		return true
	end
	local prerelease, build
	if string.sub(rest, 1, 1) == "-" then
		local plus = string.find(rest, "+", 2, true)
		if plus == nil then
			prerelease = string.sub(rest, 2)
		else
			prerelease = string.sub(rest, 2, plus - 1)
			build = string.sub(rest, plus + 1)
		end
	elseif string.sub(rest, 1, 1) == "+" then
		build = string.sub(rest, 2)
	else
		return false
	end
	if prerelease ~= nil and not is_dot_separated(prerelease, is_prerelease_ident) then
		return false
	end
	if build ~= nil and not is_dot_separated(build, is_build_ident) then
		return false
	end
	return true
end

-- The rightmost "-v" whose version is semver wins, so a version may contain "-v".
function M.parse_tool_tag(tag)
	if type(tag) ~= "string" then
		return nil
	end
	local tool, version
	local from = 1
	while true do
		local sep = string.find(tag, "-v", from, true)
		if sep == nil then
			break
		end
		local candidate = string.sub(tag, 1, sep - 1)
		local rest = string.sub(tag, sep + 2)
		if M.is_tool_name(candidate) and is_semver(rest) then
			tool = candidate
			version = rest
		end
		from = sep + 2
	end
	return tool, version
end

return M
