local released = require("released_tool")

function PLUGIN:BackendInstall(ctx)
	released.install(ctx)
	return {}
end
