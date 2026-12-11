#!/bin/sh
set -eu

if [ -z "${GITHUB_OUTPUT:-}" ]; then
	echo "GITHUB_OUTPUT is required" >&2
	exit 1
fi

sha=${GITHUB_SHA:?}
repo=${GITHUB_REPOSITORY:?}
default_branch=${DEFAULT_BRANCH:?}
ref=${GITHUB_REF:?}
: "${GH_TOKEN:?}"
root=$(CDPATH='' cd -- "$(dirname "$0")/.." && pwd)

if [ "$ref" != "refs/heads/${default_branch}" ]; then
	echo "refusing release from $ref; default branch is $default_branch" >&2
	exit 1
fi

pulls=$(gh api "repos/${repo}/commits/${sha}/pulls")
decision=$(
	printf '%s' "$pulls" | DEFAULT_BRANCH="$default_branch" node "$root/scripts/select-bump-pull.ts"
)
case $decision in
skip)
	printf '::notice::commit %s has no bump pull request; publishing nothing\n' "$sha"
	echo "action=skip" >>"$GITHUB_OUTPUT"
	;;
publish\ [a-z0-9-]*\ [0-9.]*)
	rest=${decision#publish }
	tool=${rest%% *}
	version=${rest#* }
	case $tool in
	'' | *[!a-z0-9-]*)
		echo "unexpected plan: $decision" >&2
		exit 1
		;;
	esac
	case $version in
	'' | *[!0-9.]*)
		echo "unexpected plan: $decision" >&2
		exit 1
		;;
	esac
	manifest="$root/packages/$tool/package.json"
	pkg_version=$(node "$root/scripts/read-package-version.ts" "$manifest")
	if [ "$pkg_version" != "$version" ]; then
		echo "branch bump/${tool}-v${version} does not match packages/${tool}/package.json ${pkg_version}" >&2
		exit 1
	fi
	TOOL=$tool
	export TOOL
	sh "$root/scripts/plan-dispatch.sh"
	;;
*)
	echo "unexpected plan: $decision" >&2
	exit 1
	;;
esac
