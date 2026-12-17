-- Backend plugin for mise toolshed releases.
-- https://mise.jdx.dev/backend-plugin-development.html

PLUGIN = { -- luacheck: ignore
	name = "toolshed",
	version = "1.0.0",
	description = "Install toolshed tools from checksummed GitHub releases",
	author = "Caido",
	homepage = "https://github.com/caido/mise-toolshed",
	notes = {
		"check-exact-versions, check-lockfiles, check-max-lines, and check-minimum-release-age versions are <tool>-v* GitHub releases. The plugin verifies SHA256SUMS before it installs the file. node must be on PATH to run them.",
	},
}
