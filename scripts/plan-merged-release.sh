#!/bin/sh
set -eu

mode=${1:?}
if [ -z "${GITHUB_OUTPUT:-}" ]; then
	echo "GITHUB_OUTPUT is required" >&2
	exit 1
fi

root=$(CDPATH='' cd -- "$(dirname "$0")/.." && pwd)

resolve() {
	head=${HEAD_REF:?}
	base=${BASE_REF:?}
	pr=${PR_NUMBER:?}
	default_branch=${DEFAULT_BRANCH:?}
	repo=${GITHUB_REPOSITORY:?}
	: "${GH_TOKEN:?}"

	case $pr in
	'' | *[!0-9]*)
		echo "invalid pull request number: $pr" >&2
		exit 1
		;;
	esac

	decision=$(
		HEAD_REF="$head" BASE_REF="$base" MERGED_AT=true DEFAULT_BRANCH="$default_branch" \
			node "$root/scripts/select-bump-pull.ts"
	)
	case $decision in
	skip)
		printf '::notice::pull request %s releases nothing\n' "$pr"
		echo "action=skip" >>"$GITHUB_OUTPUT"
		return
		;;
	publish\ *) ;;
	*)
		echo "unexpected plan: $decision" >&2
		exit 1
		;;
	esac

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

	body=$(gh api "repos/${repo}/pulls/${pr}")
	sha=$(printf '%s' "$body" | node "$root/scripts/select-bump-pull.ts" --merge-sha)
	{
		echo "action=ready"
		echo "tool=${tool}"
		echo "version=${version}"
		echo "sha=${sha}"
	} >>"$GITHUB_OUTPUT"
}

confirm() {
	tool=${TOOL:?}
	version=${BRANCH_VERSION:?}
	default_branch=${DEFAULT_BRANCH:?}
	: "${GH_TOKEN:?}"

	case $tool in
	'' | *[!a-z0-9-]*)
		echo "unexpected tool: $tool" >&2
		exit 1
		;;
	esac
	case $version in
	'' | *[!0-9.]*)
		echo "unexpected version: $version" >&2
		exit 1
		;;
	esac

	manifest="$root/packages/$tool/package.json"
	pkg_version=$(node "$root/scripts/read-package-version.ts" "$manifest")
	if [ "$pkg_version" != "$version" ]; then
		echo "branch bump/${tool}-v${version} does not match packages/${tool}/package.json ${pkg_version}" >&2
		exit 1
	fi
	GITHUB_REF="refs/heads/${default_branch}" TOOL="$tool" sh "$root/scripts/plan-dispatch.sh"
}

case $mode in
resolve) resolve ;;
confirm) confirm ;;
*)
	echo "usage: plan-merged-release.sh resolve|confirm" >&2
	exit 1
	;;
esac
