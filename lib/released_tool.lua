local M = {}

local DEFAULT_API = "https://api.github.com/repos/caido/mise-toolshed/releases?per_page=100"
local DEFAULT_DOWNLOAD = "https://github.com/caido/mise-toolshed/releases/download"

local LEGACY = {
	"check-pins",
}

local legacy_set = {}
for _, name in ipairs(LEGACY) do
	legacy_set[name] = true
end

local function is_legacy(tool)
	return legacy_set[tool] == true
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

local function is_tool_name(name)
	return type(name) == "string" and string.match(name, "^[a-z0-9][a-z0-9-]*$") ~= nil
end

local function is_version(version)
	if type(version) ~= "string" or version == "" then
		return false
	end
	return string.find(version, "/", 1, true) == nil
		and string.find(version, "\\", 1, true) == nil
		and string.find(version, "..", 1, true) == nil
		and string.find(version, "?", 1, true) == nil
		and string.find(version, "#", 1, true) == nil
end

local function assert_version(tool, version)
	if not is_version(version) then
		error("not a " .. tool .. " version: " .. tostring(version))
	end
end

-- The rightmost "-v" with a tool-shaped name wins, so the version may contain "-v".
local function parse_tool_tag(tag)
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
		if is_tool_name(candidate) and is_version(rest) then
			tool = candidate
			version = rest
		end
		from = sep + 2
	end
	return tool, version
end

local function parse_tool_name(tool)
	if not is_tool_name(tool) then
		error("unknown tool: " .. tostring(tool))
	end
	return tool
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

-- Tests point releases_url, or TOOLSHED_RELEASES_URL when no tool is selected, at a local GitHub releases document.
local function releases_api(options)
	if type(options) == "table" then
		local url = options.releases_url
		if type(url) == "string" and url ~= "" then
			return url
		end
	end
	local from_env = os.getenv("TOOLSHED_RELEASES_URL")
	if type(from_env) == "string" and from_env ~= "" then
		return from_env
	end
	return DEFAULT_API
end

local function get_release_pages(api)
	local http = require("http")
	local json = require("json")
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
			error("fetching releases failed: HTTP " .. tostring(resp.status_code))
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
	return pages
end

local function build_published_releases(pages)
	local found = {}
	for page_index = #pages, 1, -1 do
		local page = pages[page_index]
		for index = #page, 1, -1 do
			local release = page[index]
			local unpublished = type(release) == "table" and (release.draft == true or release.prerelease == true)
			local tag = type(release) == "table" and not unpublished and release.tag_name or nil
			local tool, version = parse_tool_tag(tag)
			if tool ~= nil then
				found[#found + 1] = { release = release, tool = tool, version = version }
			end
		end
	end
	return found
end

function M.get_published_tool_names()
	local names = {}
	local seen = {}
	for _, entry in ipairs(build_published_releases(get_release_pages(releases_api(nil)))) do
		if not seen[entry.tool] then
			seen[entry.tool] = true
			names[#names + 1] = entry.tool
		end
	end
	return names
end

local function github_versions(tool, api)
	local versions = {}
	local seen = {}
	for _, entry in ipairs(build_published_releases(get_release_pages(api))) do
		if entry.tool == tool and not seen[entry.version] then
			seen[entry.version] = true
			local item = { version = entry.version }
			local published_at = entry.release.published_at
			if type(published_at) == "string" and published_at ~= "" then
				item.created_at = published_at
			end
			versions[#versions + 1] = item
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

local function is_releases_url_set(options)
	return type(options) == "table" and type(options.releases_url) == "string" and options.releases_url ~= ""
end

function M.list_versions(tool, options)
	local name = parse_tool_name(tool)
	local mirror = mirror_of(options)
	-- A releases_url lists from a GitHub-shaped document. mirror still supplies the files.
	if is_releases_url_set(options) or mirror == nil then
		local versions = github_versions(name, releases_api(options))
		if #versions == 0 and not is_legacy(name) then
			error("unknown tool: " .. name)
		end
		return versions
	end
	if not is_legacy(name) then
		local published = github_versions(name, releases_api(nil))
		if #published == 0 then
			error("unknown tool: " .. name)
		end
	end
	return mirror_versions(name, mirror)
end

local release_install = require("release_install")

function M.install(ctx)
	local name = parse_tool_name(ctx.tool)
	if is_legacy(name) then
		error(name .. " is not installable")
	end
	release_install.install(ctx, {
		mirror_of = mirror_of,
		assert_version = assert_version,
		default_download = DEFAULT_DOWNLOAD,
	})
end

return M
