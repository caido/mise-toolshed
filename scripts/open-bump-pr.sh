#!/bin/sh
set -eu

tool=${TOOL:?}
default_branch=${DEFAULT_BRANCH:?}
repo=${GITHUB_REPOSITORY:?}
: "${GH_TOKEN:?}"

script_dir=$(CDPATH='' cd -- "$(dirname "$0")" && pwd)
root=$(git rev-parse --show-toplevel)

sh "$script_dir/require-default-branch.sh"

case $tool in
'' | *[!a-z0-9-]*)
	echo "unknown tool: $tool" >&2
	exit 1
	;;
esac

manifest="packages/$tool/package.json"
version=$(node "$script_dir/read-package-version.ts" "$root/$manifest")
case $version in
'' | *[!0-9.]*)
	echo "invalid version: $version" >&2
	exit 1
	;;
esac

branch="bump/${tool}-v${version}"
title="Bump ${tool} to ${version}"
body="Bump ${tool} to ${version}."

gh pr create --repo "$repo" --base "$default_branch" --head "$branch" --title "$title" --body "$body"
printf 'opened %s\n' "$branch"
