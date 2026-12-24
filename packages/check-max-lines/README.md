# check-max-lines

`check-max-lines` lists the files `git ls-files` tracks under the current directory and prints each file whose line count is over the limit argument.

Exact versions are `check-exact-versions`. Lockfile presence is `check-lockfiles`. Release age is `check-minimum-release-age`.

## Usage

`node` and `git` must be on `PATH`. The built command is `dist/check-max-lines.mjs`. The Release workflow publishes `check-max-lines.mjs` and `SHA256SUMS`.

- A positive integer with no leading zero is the line limit. `--include` and `--exclude` each take one glob and can repeat, before or after the limit. Each finding is one stdout line `file:line: message`. Lines are sorted by path, then line, then message, using string order for the path and the message. The process exits 0 when there are no findings and 1 when there is at least one. A scan that lists files does not write to stderr.
- `--version` as the only argument prints the version on stdout and exits 0.
- Any other argument list prints `usage: check-max-lines <limit> [--include <glob>]... [--exclude <glob>]... | check-max-lines --version` on stderr and exits 1. It does not list files. A missing glob, a glob that is empty after removing a leading `./` and every leading `/`, or a glob that starts with `--` is that usage failure.
- A current directory that is not inside a git repository prints `check-max-lines: not a git repository` on stderr and exits 1.
- When `git` is missing or `git ls-files` fails for another reason, the command prints `check-max-lines: git ls-files failed` on stderr and exits 1.

Paths are relative to the current directory. A subdirectory lists the tracked files under that directory.

## Lines

Every line counts, including comments and blank lines, except inline modules in `.rs` files whose `cfg` requires `test`, which are left out of the count by default. A line ends at `\n`. The bytes after the last `\n` count as a line when the file does not end in `\n`. An empty file has 0 lines. `\r\n` is one line break.

The finding line is the first line past the limit. The message is `<count> lines exceed limit <limit>`.

A tracked path that cannot be read is a finding at line 1: `tracked path is unreadable`. A symlink counts the link text, not the target. A tracked directory is not a file.

A tracked file whose bytes include a NUL byte is not counted, including when an include glob matches it.

A file that is not in the index is not listed.

## Globs

`--include` and `--exclude` choose tracked files. With no `--include`, the skips below apply. With one or more `--include` globs, a tracked file is counted only when it matches an include glob. Those skips do not apply, so an include glob can count a test file. An `--exclude` match is not counted, including when the file also matches an include glob.

Repeat the flag for another glob. A glob matches `/`-separated paths relative to the current directory.

- `*` matches any characters inside one path segment, including none. It does not match `/`.
- `?` matches one character inside one path segment.
- A segment that is `**` matches any number of segments, including none. `src/**/*.ts` matches `src/app.ts` and `src/nested/app.ts`.
- A glob with no `/` matches the basename in any directory. `*.md` matches `README.md` and `docs/guide.md`.
- A glob with `/` matches the whole relative path. `src/*.ts` matches `src/app.ts` and does not match `src/nested/app.ts`.
- A leading `./` is removed, then every leading `/` is removed. `./src/*.ts` and `//src/*.ts` match `src/app.ts`.
- `\` escapes the next character. `src/a\*.ts` matches `src/a*.ts` and does not match `src/aX.ts`.
- `{`, `}`, `[`, and `]` are literal characters.
- Matching is case-sensitive. `*.md` does not match `notes.MD`.

## Skips

With no `--include`, a tracked path is not counted when it is a lockfile, a generated file, a test file, or a snapshot. Basename patterns are case-insensitive. Directory names are case-sensitive. Every other tracked file is counted, including Markdown and a fixture such as `cases.json`.

- A lockfile basename ends with `.lock`, `.lockb`, or `.lockfile`, or matches `*-lock.json`, `*-lock.yaml`, `*-lock.yml`, `*-lock.toml`, `*.lock.json`, `*.lock.yaml`, `*.lock.yml`, or `*.lock.toml`. `go.sum`, `npm-shrinkwrap.json`, and `Package.resolved` are lockfiles. `lock.ts`, `clock.ts`, and `foo_lock.json` are not lockfiles.
- A generated file sits in a directory named `generated`, `__generated__`, or `dist`, or its basename contains `.generated.` or ends with `.gen.ts`, `.gen.tsx`, `.gen.js`, `.gen.mjs`, `.gen.cjs`, `.min.js`, `.min.css`, `.pb.go`, `.pb.ts`, or `_pb2.py`. `generated.ts` is not a generated file.
- A test file basename matches `*.test.*` or `*.spec.*`, such as `foo.test.ts`, `foo.spec.ts`, `foo.test.d.ts`, and `foo.spec.d.ts`. `test/cases.json` is not a test file.
- A snapshot basename ends with `.snap`, or the file is under `__snapshots__` or a directory whose name ends with `-snapshots`.

## Tests

`mise run test` builds the package and runs `vitest run`.
