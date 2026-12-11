local M = {}

local DEFAULT_API = "https://api.github.com/repos/caido/mise-toolshed/releases?per_page=100"
local DEFAULT_DOWNLOAD = "https://github.com/caido/mise-toolshed/releases/download"

local RELEASED = {
	"check-exact-versions",
	"check-lockfiles",
	"check-minimum-release-age",
}

local LEGACY = {
	"check-pins",
}

local released_set = {}
for _, name in ipairs(RELEASED) do
	released_set[name] = true
end

local known_set = {}
for _, name in ipairs(RELEASED) do
	known_set[name] = true
end
for _, name in ipairs(LEGACY) do
	known_set[name] = true
end

function M.is_released(tool)
	return released_set[tool] == true
end

function M.is_known(tool)
	return known_set[tool] == true
end

function M.released_names()
	local names = {}
	for index, name in ipairs(RELEASED) do
		names[index] = name
	end
	return names
end

local function trim_slash(url)
	while string.sub(url, -1) == "/" do
		url = string.sub(url, 1, -2)
	end
	return url
end

local function mirror_of(options)
	if type(options) ~= "table" then
		return nil
	end
	local mirror = options.mirror
	if type(mirror) ~= "string" or mirror == "" then
		return nil
	end
	return trim_slash(mirror)
end

local function assert_version(tool, version)
	if
		type(version) ~= "string"
		or version == ""
		or string.find(version, "/", 1, true)
		or string.find(version, "\\", 1, true)
		or string.find(version, "..", 1, true)
		or string.find(version, "?", 1, true)
		or string.find(version, "#", 1, true)
	then
		error("not a " .. tool .. " version: " .. tostring(version))
	end
end

local function next_link(link)
	if type(link) ~= "string" then
		return nil
	end
	for part in string.gmatch(link, "[^,]+") do
		local quoted = string.find(part, 'rel="next"', 1, true) ~= nil
		local plain = string.find(part, "rel=next", 1, true) ~= nil
		if quoted or plain then
			return string.match(part, "<([^>]+)>")
		end
	end
	return nil
end

-- Tests point releases_url at a local document with the GitHub releases shape.
local function releases_api(options)
	if type(options) ~= "table" then
		return DEFAULT_API
	end
	local url = options.releases_url
	if type(url) ~= "string" or url == "" then
		return DEFAULT_API
	end
	return url
end

local function github_versions(tool, api)
	local http = require("http")
	local json = require("json")
	local prefix = tool .. "-v"
	local pages = {}
	local url = api
	local headers = {
		["Accept"] = "application/vnd.github+json",
		["User-Agent"] = "caido-mise-toolshed",
		["X-GitHub-Api-Version"] = "2022-11-28",
	}
	for _ = 1, 20 do
		local resp = http.get({ url = url, headers = headers })
		if resp.status_code ~= 200 then
			return nil, "fetching releases failed: HTTP " .. tostring(resp.status_code)
		end
		pages[#pages + 1] = json.decode(resp.body)
		url = next_link(resp.headers and resp.headers["link"])
		if url == nil then
			break
		end
	end
	if url ~= nil then
		error("too many GitHub release pages")
	end
	local versions = {}
	local seen = {}
	for page_index = #pages, 1, -1 do
		local page = pages[page_index]
		for index = #page, 1, -1 do
			local release = page[index]
			local tag = type(release) == "table" and release.tag_name or nil
			local unpublished = type(release) == "table" and (release.draft == true or release.prerelease == true)
			if unpublished then
				tag = nil
			end
			if type(tag) == "string" and string.sub(tag, 1, #prefix) == prefix then
				local version = string.sub(tag, #prefix + 1)
				if version ~= "" and not seen[version] then
					seen[version] = true
					local entry = { version = version }
					if type(release.published_at) == "string" and release.published_at ~= "" then
						entry.created_at = release.published_at
					end
					versions[#versions + 1] = entry
				end
			end
		end
	end
	return versions
end

local function mirror_versions(tool, mirror)
	local http = require("http")
	local json = require("json")
	local url = mirror .. "/" .. tool .. "/index.json"
	local resp = http.get({ url = url })
	if resp.status_code ~= 200 then
		error("fetching " .. url .. " failed: HTTP " .. tostring(resp.status_code))
	end
	local decoded = json.decode(resp.body)
	if type(decoded) ~= "table" or type(decoded.versions) ~= "table" then
		error("index.json has no versions for " .. tool)
	end
	return decoded.versions
end

local function fetch_versions(tool, options)
	-- A releases_url lists from a GitHub-shaped document. mirror still supplies the files.
	if type(options) == "table" and type(options.releases_url) == "string" and options.releases_url ~= "" then
		return github_versions(tool, options.releases_url)
	end
	local mirror = mirror_of(options)
	if mirror ~= nil then
		return mirror_versions(tool, mirror)
	end
	return github_versions(tool, releases_api(options))
end

function M.list_versions(tool, options)
	if not M.is_known(tool) then
		error("unknown tool: " .. tostring(tool))
	end
	local versions, err = fetch_versions(tool, options)
	-- mise install lists versions before it installs. A rejected release list
	-- must still let a legacy tool reach "is not installable".
	if err ~= nil and not M.is_released(tool) then
		return {}
	end
	if err ~= nil then
		error(err)
	end
	return versions
end

local release_install = require("release_install")

function M.install(ctx)
	local tool = ctx.tool
	if M.is_known(tool) and not M.is_released(tool) then
		error(tool .. " is not installable")
	end
	if not M.is_released(tool) then
		error("unknown tool: " .. tostring(tool))
	end
	release_install.install(ctx, {
		mirror_of = mirror_of,
		assert_version = assert_version,
		default_download = DEFAULT_DOWNLOAD,
	})
end

return M
