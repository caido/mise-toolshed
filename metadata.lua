-- Backend plugin for mise toolshed releases.
-- https://mise.jdx.dev/backend-plugin-development.html

PLUGIN = { -- luacheck: ignore
	name = "toolshed",
	version = "1.0.0",
	description = "Install toolshed tools from checksummed GitHub releases",
	author = "Caido",
	homepage = "https://github.com/caido/mise-toolshed",
	notes = {
		"A tool with a published <tool>-v* GitHub release installs from that release. The plugin verifies SHA256SUMS before it installs the file. node must be on PATH to run it. check-pins is not installed.",
	},
}
