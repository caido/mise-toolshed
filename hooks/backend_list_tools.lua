local released = require("released_tool")

function PLUGIN:BackendListTools(ctx)
	local tools = {}
	for _, name in ipairs(released.get_published_tool_names()) do
		tools[#tools + 1] = { name = name }
	end
	return { tools = tools }
end
