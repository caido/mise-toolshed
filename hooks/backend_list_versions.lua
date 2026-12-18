local released = require("released_tool")

function PLUGIN:BackendListVersions(ctx)
	return { versions = released.list_versions(ctx.tool, ctx.options) }
end
