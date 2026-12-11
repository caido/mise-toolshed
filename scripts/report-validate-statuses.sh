#!/bin/sh
set -eu

repo=${GITHUB_REPOSITORY:?}
sha=${GITHUB_SHA:?}
server=${GITHUB_SERVER_URL:?}
run_id=${GITHUB_RUN_ID:?}
: "${GH_TOKEN:?}"

results=${RESULTS:?}
typecheck=$(printf '%s\n' "$results" | cut -d '|' -f 1)
lint=$(printf '%s\n' "$results" | cut -d '|' -f 2)
semgrep=$(printf '%s\n' "$results" | cut -d '|' -f 3)
build=$(printf '%s\n' "$results" | cut -d '|' -f 4)
test_result=$(printf '%s\n' "$results" | cut -d '|' -f 5)
format=$(printf '%s\n' "$results" | cut -d '|' -f 6)
plugin=$(printf '%s\n' "$results" | cut -d '|' -f 7)
pins=$(printf '%s\n' "$results" | cut -d '|' -f 8)
lines=$(printf '%s\n' "$results" | cut -d '|' -f 9)
fields=$(printf '%s\n' "$results" | awk -F '|' '{ print NF }')
if [ "$fields" -ne 9 ]; then
	echo "expected 9 results" >&2
	exit 1
fi

case $repo in
[A-Za-z0-9_.-][A-Za-z0-9_.-]*/[A-Za-z0-9_.-][A-Za-z0-9_.-]*) ;;
*)
	echo "invalid repository: $repo" >&2
	exit 1
	;;
esac

case $sha in
*[!0-9a-fA-F]*)
	echo "invalid sha: $sha" >&2
	exit 1
	;;
esac
if [ "${#sha}" -ne 40 ]; then
	echo "invalid sha: $sha" >&2
	exit 1
fi

case $run_id in
'' | *[!0-9]*)
	echo "invalid run id: $run_id" >&2
	exit 1
	;;
esac

state_for() {
	case $1 in
	success)
		printf '%s\n' success
		;;
	failure | cancelled | skipped)
		printf '%s\n' failure
		;;
	*)
		echo "unexpected result: $1" >&2
		return 1
		;;
	esac
}

require_result() {
	state_for "$1" >/dev/null
}

require_result "$typecheck"
require_result "$lint"
require_result "$semgrep"
require_result "$build"
require_result "$test_result"
require_result "$format"
require_result "$plugin"
require_result "$pins"
require_result "$lines"

post() {
	context=$1
	result=$2
	state=$(state_for "$result")
	gh api --method POST "repos/${repo}/statuses/${sha}" \
		-f "state=${state}" \
		-f "context=${context}" \
		-f "description=${context}" \
		-f "target_url=${server}/${repo}/actions/runs/${run_id}"
}

post "Typecheck" "$typecheck"
post "Lint" "$lint"
post "Semgrep" "$semgrep"
post "Build" "$build"
post "Test" "$test_result"
post "Format" "$format"
post "Test plugin" "$plugin"
post "Pins" "$pins"
post "Lines" "$lines"
