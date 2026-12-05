local released = require("released_tool")

function PLUGIN:BackendInstall(ctx)
	local tool = ctx.tool
	if released.is_released(tool) then
		released.install(ctx)
		return {}
	end
	if released.is_known(tool) then
		error(tool .. " is not installable")
	end

	error("unknown tool: " .. tostring(tool))
end
