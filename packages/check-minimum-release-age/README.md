# check-minimum-release-age

`check-minimum-release-age` scans one directory tree and prints pnpm, mise, and uv release-age settings that are missing or below 7 days. It is the [STD-008](https://github.com/caido/engineering/blob/main/standards/STD-008-minimum-release-age.md) tool.

The check reads configuration only. It does not call a registry. `minimumReleaseAgeExclude` is ignored. Cargo, Cross, and other tools are out of scope.

## Usage

`node` must be on `PATH`. The built command is `dist/check-minimum-release-age.mjs`. A released install is the `check-minimum-release-age` executable.

- No arguments scans the current directory. Each finding is one stdout line `file:line: message`. Lines are sorted by path, then line, then message, using string order for the path and the message. The process exits 0 when there are no findings and 1 when there is at least one. A scan does not write to stderr.
- `--version` as the only argument prints the version on stdout and exits 0.
- Any other argument list, including a path, `--help`, or `--version` repeated, prints `usage: check-minimum-release-age --version` on stderr and exits 1. It does not scan.

The walk does not follow symbolic links. A directory named `node_modules`, `.git`, or `dist` is not entered.

## Supported files

A file is classified by its path relative to the scanned directory, with `/` separators. Anything that does not match a subsection below is ignored. A directory with none of these files exits 0.

A file that cannot be read is one finding:

- `pnpm-workspace is not valid`
- `mise is not valid`
- `pyproject is not valid`
- `uv is not valid`

A directory that cannot be read is `directory is not readable` on line 1. The scan still reports every other finding.

### pnpm-workspace.yaml

Any file named `pnpm-workspace.yaml`, at any depth.

The top-level `minimumReleaseAge` key is a number of minutes. The last top-level assignment wins. A missing key is `minimumReleaseAge is not set` on line 1. A value that is not a base-10 number, or is below `10080`, is `minimumReleaseAge must be at least 10080 minutes` on the key's line. `10080` passes. `minimumReleaseAgeExclude` does not change the result.

### mise config

`mise.toml` at any depth, and any `*.toml` file whose parent directory is named `.mise`.

`minimum_release_age` must be a TOML string under `[settings]`, or `settings.minimum_release_age` before the first table. A missing key is `minimum_release_age is not set` on line 1.

`.mise/config.<env>.toml` is an overlay of `.mise/config.toml` in the same directory. `<env>` is one segment of letters, digits, `_`, or `-`, such as `dev`, `netlify`, or `local`. The overlay may omit `minimum_release_age` when that base assigns the key. The base value can be below 7 days or not a duration. The base is still judged on its own text, so a missing key or a value below 7 days is one finding on the base and is not repeated on the overlay. An overlay that assigns the key is judged on that assignment alone. When the base is missing, unreadable, or does not assign the key, the overlay must set its own duration of at least 7 days. `mise.toml` and any other `*.toml` name do not inherit, and they do not grant inheritance. One `.mise` directory does not cover another.

The string must be a mise duration of at least 7 days. mise parses that string with jiff, which accepts a friendly duration, an ISO 8601 duration such as `P7D` or `PT168.0H`, and a bare integer of seconds. A fraction on an ISO year, month, week, or day, such as `P7.0D`, is not a mise duration. Friendly units are lowercase `y`, `mo`, `w`, `d`, `h`, `m`, `s`, `ms`, `us`, and `ns`, written from larger to smaller. `m` is minutes. A fraction is allowed only on the last unit, and only for hours or smaller. `168:00:00` is 168 hours. A leading `+` is allowed. `0s`, `7d ago`, and a leading `-` are not a 7-day duration. `7d`, `168h`, `1w`, `6d24h`, `6d, 24h`, `168,0h`, and `10080m` pass. `6d`, `10079m`, `7.5d`, `7D`, `24h6d`, and `6d,24h` do not.

An absolute date is a finding, including `2026-01-01` and `2024-06-01T12:00:00Z`. A non-string, a shorter duration, a date, and any other text are `minimum_release_age must be at least 7d` on the assignment line.

These names are not mise files: `.mise.toml`, `mise.local.toml`, `.config/mise/config.toml`, `.miserc.toml`.

### uv config

Any file named `pyproject.toml` or `uv.toml`, at any depth. Each file is judged on its own text. A value in one file does not cover the other. `uv.lock` is not read. An `exclude-newer` timestamp in `uv.lock` is not a finding.

`uv.toml` whose parent directory is `.mise` is also a mise config. It keeps the mise rule above and this uv rule. `pyproject.toml` is not a mise config.

In `pyproject.toml`, the required `exclude-newer` is a TOML string under `[tool.uv]`, or `tool.uv.exclude-newer` before the first table, or `uv.exclude-newer` under `[tool]`. `[tool."uv"]` is that table. `["tool.uv"]` is one key and is not. In `uv.toml`, the required `exclude-newer` is a TOML string before the first table. A missing key is `exclude-newer is not set` on line 1. A repeated key makes the file invalid. Each element of an array table is its own key. A quoted assignment is one component, so `"tool.uv.exclude-newer"` is not the required key. A different dotted key is judged on its own, so `tool.uv.pip.exclude-newer` does not replace `tool.uv.exclude-newer`. An `exclude-newer` in another table, including `[tool.uv.pip]`, `[pip]`, an index table, and an inline table such as `pip = { exclude-newer = "1 day" }`, does not satisfy the required key. That assignment is still judged. Text inside a string or an array is not a setting. A backslash before a quote does not end a multiline basic string.

The string must be a duration of at least 7 days. uv accepts a friendly duration and an ISO 8601 duration. A day is 24 hours. A multiline string and a backslash line continuation parse as the single-line value. A leading `-` uses the magnitude, so `-7 days` passes and `-6 days` does not. `7 days`, `1 week`, `168 hours`, `7d`, `P7D`, and `PT168H` pass. `6 days`, `1 day`, and `P6D` do not. A year or a month is not a duration, including `1 year`, `1 month`, `P1Y`, and `P1M`. `false` disables the setting.

An absolute date or timestamp is a finding, including `2026-01-01` and `2024-06-01T12:00:00Z`. A non-string, a shorter duration, a date, a timestamp, and any other text are `exclude-newer must be at least 7 days`. The line is the first line that starts with the key, inside its table header when that header is in the file, then the first such line anywhere. A dotted key or a key inside an inline table does not start a line, so the line is the table header, or line 1 when that header is absent. The line does not change whether the check passes.

`exclude-newer-package` is a finding in any table when it assigns at least one package, when a dotted key names a package such as `exclude-newer-package.tqdm`, or when a table named `exclude-newer-package` contains a key. In `pyproject.toml` that table is `[tool.uv.exclude-newer-package]`. In `uv.toml` it is `[exclude-newer-package]`. `[tool.uv.pip]` and `[pip]` count too. The finding is `exclude-newer-package is set` on that same kind of line. An empty inline table, such as `exclude-newer-package = {}`, is not a finding. The check does not read the package duration. `false` for one package is still a finding.

## Standards

STD-008 is enforced for the pnpm, mise, and uv rules above. Seven days is `10080` minutes for pnpm and a duration of `604800000` milliseconds for mise and uv. Calendar months and years in a mise duration are measured from 2025-01-01, which is the anchor mise uses when it converts a span to a duration. uv rejects a year or a month instead of converting it.

## Tests

`mise run test` builds the package and runs `vitest run`. Scan cases live in `test/cases.json`. Each case receives a `fixtureDir` from the Vitest context, writes its `files` there, and runs the built command. A case with `pending` is a Vitest todo for behavior that is not implemented yet. Its name starts with `pending`. The todo is reported and does not fail the run. Removing `pending` runs the case.
