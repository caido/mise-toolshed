# check-max-lines

`check-max-lines` lists the files `git ls-files` tracks under the current directory and prints each file whose line count is over the limit argument. Comments and blank lines count. Lockfiles, generated files, test files such as `*.test.*` and `*.spec.*`, and snapshots are not counted when no `--include` glob is set. Markdown and `cases.json` are counted. A file whose bytes include a NUL byte is not counted. `--include` counts only matching files, and an `--exclude` match is not counted. When every counted file is within the limit, the command prints nothing and exits 0. `--version` prints the version. Any other argument list prints usage and does not list files.

## Sub-features

- `lines-over` exits 1 when a tracked file has more lines than the limit, including a comment line and a blank line.
- `lines-within` exits 0 when that file is within the limit.
- `lines-skipped` exits 0 when a long lockfile, a long `*.test.ts` file, and a long snapshot are tracked beside a one-line source file.
- `lines-fixture` exits 1 when `cases.json` is over the limit.
- `lines-version` prints the package version.
- `lines-usage` rejects an argument other than `--version`, one positive integer, or `--include` and `--exclude` globs with that integer.
- `lines-binary` exits 0 when the only tracked file over the limit contains a NUL byte.
- `lines-exclude` exits 0 when `--exclude '*.md'` is the only glob and the long tracked file is Markdown.
- `lines-include` exits 1 when `--include 'src/**/*.ts'` counts a long test file and a nested source file, and does not count a long Markdown file.

## How to get to it (user POV)

- From a git repository, run `node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" <limit>`. `$REPO` is the absolute path of the checkout.
- Run the same command with `--version`.
- Run the same command with `--include` or `--exclude` after the limit.
- Run the same command with any other argument list, such as `--help`.

## Driving it with session.sh

Preconditions:

- Doctor has exited 0 in this `session.sh` invocation.
- `$REPO`, `$SCRATCH`, and `$EVIDENCE` are set, and `log` is defined.
- `git` is on `PATH`.

- **lines-over.** Track `src/app.ts` with a comment line, a blank line, and a code line. Run the command with limit `2`. Exit status is 1, stdout is `src/app.ts:3: 3 lines exceed limit 2` plus a newline, and stderr is empty.
- **lines-within.** Run that same tree with limit `3`. Exit status is 0, and stdout and stderr are empty.
- **lines-skipped.** Track a one-line `src/ok.ts`, a three-line `pnpm-lock.yaml`, a three-line `src/app.test.ts`, and a three-line `__snapshots__/app.snap`. Run with limit `1`. Exit status is 0, and stdout and stderr are empty.
- **lines-fixture.** Track `cases.json` with three lines. Run with limit `2`. Exit status is 1, stdout is `cases.json:3: 3 lines exceed limit 2` plus a newline, and stderr is empty.
- **lines-version.** Run `--version`. Exit status is 0, stdout is the `version` field of `packages/check-max-lines/package.json` plus a newline, and stderr is empty.
- **lines-usage.** Run `--help`. Exit status is 1, stdout is empty, and stderr is `usage: check-max-lines <limit> [--include <glob>]... [--exclude <glob>]... | check-max-lines --version` plus a newline.
- **lines-binary.** Track `logo.bin` whose bytes include a NUL byte and more than one line. Run with limit `1`. Exit status is 0, and stdout and stderr are empty.
- **lines-exclude.** Track a three-line `README.md`. Run with limit `1` and `--exclude '*.md'`. Exit status is 0, and stdout and stderr are empty.
- **lines-include.** Track a three-line `README.md`, a three-line `src/nested/app.ts`, and a three-line `src/app.test.ts`. Run with limit `2` and `--include 'src/**/*.ts'`. Exit status is 1, stderr is empty, and stdout is `src/app.test.ts:3: 3 lines exceed limit 2` then `src/nested/app.ts:3: 3 lines exceed limit 2`.

```sh
sh .agents/skills/playbook-verify-toolshed/session.sh check-max-lines <<'EOF'
TREE="$SCRATCH/tree"
mkdir -p "$TREE/src"
git -C "$TREE" init -b main
printf '%s\n' '// comment' '' 'code' >"$TREE/src/app.ts"
git -C "$TREE" add -- src/app.ts
status=0
(CDPATH='' cd -- "$TREE" && node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" 2 >"$SCRATCH/over.out" 2>"$SCRATCH/over.err") || status=$?
log "lines-over status=$status"
{
	printf '%s\n' '--- stdout ---'
	cat "$SCRATCH/over.out"
	printf '%s\n' '--- stderr ---'
	cat "$SCRATCH/over.err"
} >>"$EVIDENCE"
test "$status" -eq 1
test ! -s "$SCRATCH/over.err"
printf '%s\n' 'src/app.ts:3: 3 lines exceed limit 2' >"$SCRATCH/over.expected"
cmp -s "$SCRATCH/over.expected" "$SCRATCH/over.out"

status=0
(CDPATH='' cd -- "$TREE" && node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" 3 >"$SCRATCH/within.out" 2>"$SCRATCH/within.err") || status=$?
log "lines-within status=$status"
{
	printf '%s\n' '--- stdout ---'
	cat "$SCRATCH/within.out"
	printf '%s\n' '--- stderr ---'
	cat "$SCRATCH/within.err"
} >>"$EVIDENCE"
test "$status" -eq 0
test ! -s "$SCRATCH/within.out"
test ! -s "$SCRATCH/within.err"

SKIP="$SCRATCH/skip"
mkdir -p "$SKIP/src" "$SKIP/__snapshots__"
git -C "$SKIP" init -b main
printf '%s\n' 'a' >"$SKIP/src/ok.ts"
printf '%s\n' line line line >"$SKIP/pnpm-lock.yaml"
printf '%s\n' line line line >"$SKIP/src/app.test.ts"
printf '%s\n' line line line >"$SKIP/__snapshots__/app.snap"
git -C "$SKIP" add -- src/ok.ts pnpm-lock.yaml src/app.test.ts __snapshots__/app.snap
status=0
(CDPATH='' cd -- "$SKIP" && node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" 1 >"$SCRATCH/skipped.out" 2>"$SCRATCH/skipped.err") || status=$?
log "lines-skipped status=$status"
{
	printf '%s\n' '--- stdout ---'
	cat "$SCRATCH/skipped.out"
	printf '%s\n' '--- stderr ---'
	cat "$SCRATCH/skipped.err"
} >>"$EVIDENCE"
test "$status" -eq 0
test ! -s "$SCRATCH/skipped.out"
test ! -s "$SCRATCH/skipped.err"

FIX="$SCRATCH/fixture"
mkdir -p "$FIX"
git -C "$FIX" init -b main
printf '%s\n' '{' '  "name": "fixture"' '}' >"$FIX/cases.json"
git -C "$FIX" add -- cases.json
status=0
(CDPATH='' cd -- "$FIX" && node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" 2 >"$SCRATCH/fixture.out" 2>"$SCRATCH/fixture.err") || status=$?
log "lines-fixture status=$status"
{
	printf '%s\n' '--- stdout ---'
	cat "$SCRATCH/fixture.out"
	printf '%s\n' '--- stderr ---'
	cat "$SCRATCH/fixture.err"
} >>"$EVIDENCE"
test "$status" -eq 1
test ! -s "$SCRATCH/fixture.err"
printf '%s\n' 'cases.json:3: 3 lines exceed limit 2' >"$SCRATCH/fixture.expected"
cmp -s "$SCRATCH/fixture.expected" "$SCRATCH/fixture.out"

status=0
node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" --version >"$SCRATCH/ver.out" 2>"$SCRATCH/ver.err" || status=$?
log "lines-version status=$status"
{
	printf '%s\n' '--- stdout ---'
	cat "$SCRATCH/ver.out"
	printf '%s\n' '--- stderr ---'
	cat "$SCRATCH/ver.err"
} >>"$EVIDENCE"
test "$status" -eq 0
test ! -s "$SCRATCH/ver.err"
expected=$(node -p 'require(process.argv[1]).version' "$REPO/packages/check-max-lines/package.json")
printf '%s\n' "$expected" >"$SCRATCH/ver.expected"
cmp -s "$SCRATCH/ver.expected" "$SCRATCH/ver.out"

status=0
node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" --help >"$SCRATCH/usage.out" 2>"$SCRATCH/usage.err" || status=$?
log "lines-usage status=$status"
{
	printf '%s\n' '--- stdout ---'
	cat "$SCRATCH/usage.out"
	printf '%s\n' '--- stderr ---'
	cat "$SCRATCH/usage.err"
} >>"$EVIDENCE"
test "$status" -eq 1
test ! -s "$SCRATCH/usage.out"
printf '%s\n' 'usage: check-max-lines <limit> [--include <glob>]... [--exclude <glob>]... | check-max-lines --version' >"$SCRATCH/usage.expected"
cmp -s "$SCRATCH/usage.expected" "$SCRATCH/usage.err"

BIN="$SCRATCH/binary"
mkdir -p "$BIN"
git -C "$BIN" init -b main
printf 'a\0b\n\n\n' >"$BIN/logo.bin"
git -C "$BIN" add -- logo.bin
status=0
(CDPATH='' cd -- "$BIN" && node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" 1 >"$SCRATCH/binary.out" 2>"$SCRATCH/binary.err") || status=$?
log "lines-binary status=$status"
{
	printf '%s\n' '--- stdout ---'
	cat "$SCRATCH/binary.out"
	printf '%s\n' '--- stderr ---'
	cat "$SCRATCH/binary.err"
} >>"$EVIDENCE"
test "$status" -eq 0
test ! -s "$SCRATCH/binary.out"
test ! -s "$SCRATCH/binary.err"

EXCL="$SCRATCH/exclude"
mkdir -p "$EXCL"
git -C "$EXCL" init -b main
printf '%s\n' line line line >"$EXCL/README.md"
git -C "$EXCL" add -- README.md
status=0
(CDPATH='' cd -- "$EXCL" && node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" 1 --exclude '*.md' >"$SCRATCH/exclude.out" 2>"$SCRATCH/exclude.err") || status=$?
log "lines-exclude status=$status"
{
	printf '%s\n' '--- stdout ---'
	cat "$SCRATCH/exclude.out"
	printf '%s\n' '--- stderr ---'
	cat "$SCRATCH/exclude.err"
} >>"$EVIDENCE"
test "$status" -eq 0
test ! -s "$SCRATCH/exclude.out"
test ! -s "$SCRATCH/exclude.err"

INC="$SCRATCH/include"
mkdir -p "$INC/src/nested"
git -C "$INC" init -b main
printf '%s\n' line line line >"$INC/README.md"
printf '%s\n' line line line >"$INC/src/nested/app.ts"
printf '%s\n' line line line >"$INC/src/app.test.ts"
git -C "$INC" add -- README.md src/nested/app.ts src/app.test.ts
status=0
(CDPATH='' cd -- "$INC" && node "$REPO/packages/check-max-lines/dist/check-max-lines.mjs" 2 --include 'src/**/*.ts' >"$SCRATCH/include.out" 2>"$SCRATCH/include.err") || status=$?
log "lines-include status=$status"
{
	printf '%s\n' '--- stdout ---'
	cat "$SCRATCH/include.out"
	printf '%s\n' '--- stderr ---'
	cat "$SCRATCH/include.err"
} >>"$EVIDENCE"
test "$status" -eq 1
test ! -s "$SCRATCH/include.err"
printf '%s\n' 'src/app.test.ts:3: 3 lines exceed limit 2' 'src/nested/app.ts:3: 3 lines exceed limit 2' >"$SCRATCH/include.expected"
cmp -s "$SCRATCH/include.expected" "$SCRATCH/include.out"
EOF
```

## Gotchas

- The command reads the git index. A file that is written and not added is not counted.
- `lines-skipped` keeps `src/ok.ts` at one line. A counted file over the limit fails that step.
- `lines-fixture` uses its own repository. A counted file left over from another step would appear in the same stdout.
- The scan lists files under the current directory. Run it from the repository that holds the fixture, not from the checkout, except for `--version` and the usage check.
