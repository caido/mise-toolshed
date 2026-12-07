#!/bin/sh
set -eu

root=$(CDPATH='' cd -- "$(dirname "$0")/.." && pwd)
tools=$(node "$root/scripts/check-bump-tools.mjs")

while IFS= read -r tool; do
	if [ -z "$tool" ]; then
		continue
	fi
	version=$(node "$root/scripts/read-package-version.ts" "$root/packages/$tool/package.json")
	tag="${tool}-v${version}"
	plan=$(sh "$root/scripts/plan-release.sh" "$tag")
	case "$plan" in
	"publish ${tool} ${version}") ;;
	*)
		echo "unexpected plan: $plan" >&2
		exit 1
		;;
	esac
done <<EOF
$tools
EOF
