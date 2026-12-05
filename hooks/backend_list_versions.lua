local released = require("released_tool")

function PLUGIN:BackendListVersions(ctx)
	local tool = ctx.tool
	if released.is_known(tool) then
		return { versions = released.list_versions(tool, ctx.options) }
	end

	error("unknown tool: " .. tostring(tool))
end
