#!/bin/sh
# Shared by the semgrep tasks. uv has no config key for this path.
# The caller sets root to the repository root.
: "${root:?}"
cache_home=${XDG_CACHE_HOME:-"$HOME/.cache"}
export UV_PROJECT_ENVIRONMENT="$cache_home/mise-toolshed/semgrep"
export semgrep_project="$root/.mise/semgrep"
