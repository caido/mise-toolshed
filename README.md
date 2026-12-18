# mise-toolshed

[mise](https://mise.jdx.dev/) backend plugin that installs a tool once that tool has a published `<tool>-v*` GitHub release. Drafts and prereleases are left out. A new tool installs when its first release is published. That release does not need a plugin change.

Tools this repository publishes:

- **`toolshed:check-exact-versions`**, **`toolshed:check-lockfiles`**, **`toolshed:check-max-lines`**, and **`toolshed:check-minimum-release-age`**: released commands. Pushing `<tool>-v<semver>` publishes `<tool>.mjs` and `SHA256SUMS`. The plugin downloads that release and refuses the install when the SHA-256 does not match. Each tool is first released as `1.0.0`.

## Released check tools

`node` must be on `PATH` when a check tool runs. A consumer without `node` adds an exact `node` version to `[tools]`.

```toml
[plugins]
toolshed = "https://github.com/caido/mise-toolshed#<40-hex sha>"

[tools]
"toolshed:check-exact-versions" = "1.0.0"
"toolshed:check-lockfiles" = "1.0.0"
"toolshed:check-max-lines" = "1.0.0"
"toolshed:check-minimum-release-age" = "1.0.0"
```

`check-max-lines` 1.0.0 does not accept `--include` or `--exclude`, and it counts a file whose bytes include a NUL byte. The next published minor release of `check-max-lines` accepts those flags and does not count that file.

`mise search toolshed:` lists every tool with at least one published GitHub release whose tag is `<tool>-v*`. The list is oldest first: a tool appears at its earliest published release. Drafts and prereleases are left out.

`mise ls-remote toolshed:<tool>` lists bare versions from those releases. The list is oldest first, in the order GitHub published them, and each entry carries that release's `published_at` as `created_at`. It does not list `latest`. A tool with no published `<tool>-v*` release fails with `unknown tool`. `mise install` downloads `<tool>.mjs` and `SHA256SUMS` from `https://github.com/caido/mise-toolshed/releases/download/<tool>-v<version>/`, checks the digest, and installs the file as `<tool>` on `PATH`. On Windows it also writes `<tool>.cmd` beside that file. The `.cmd` runs the file with `node`. A version with no release file fails with `no release for <tool> <version>`.

Set `mirror` to the base URL of a mirror. For every tool except `check-pins`, `mise ls-remote` fails with `unknown tool` when that tool has no published `<tool>-v*` GitHub release, and otherwise lists versions from `<mirror>/<tool>/index.json`. Set `TOOLSHED_RELEASES_URL` to a local releases document to use that document instead of the GitHub releases URL. Versions still come from `<mirror>/<tool>/index.json`. Set `releases_url` on the tool to list versions from `releases_url`. The mirror supplies `<tool>.mjs` and `SHA256SUMS` at `<mirror>/<tool>/<version>/`.

```toml
"toolshed:check-lockfiles" = { version = "1.0.1", mirror = "https://artifacts.example.com" }
```

`check-pins` is not installed anymore. `mise ls-remote toolshed:check-pins` lists GitHub releases tagged `check-pins-v*`. `mise exec` still runs a copy that is already on disk. `mise install` refuses it.

What `check-exact-versions` flags is in [packages/check-exact-versions/README.md](packages/check-exact-versions/README.md). What `check-lockfiles` flags is in [packages/check-lockfiles/README.md](packages/check-lockfiles/README.md). What `check-max-lines` flags is in [packages/check-max-lines/README.md](packages/check-max-lines/README.md). What `check-minimum-release-age` flags is in [packages/check-minimum-release-age/README.md](packages/check-minimum-release-age/README.md). `packages/shared` is private and is not released.

## Publish a release

Dispatch Bump version, merge the pull request, then dispatch Release.

On the default branch, dispatch Bump version. Choose `tool` from `check-exact-versions`, `check-lockfiles`, `check-max-lines`, or `check-minimum-release-age`, and choose `part` of `major`, `minor`, or `patch`. The workflow pushes branch `bump/<tool>-v<version>` and opens a pull request into the default branch.

```bash
gh workflow run bump-version.yml --ref main -f tool=check-exact-versions -f part=patch
```

Dispatch Validate on that branch. The pull request shows a status for each Validate job.

```bash
gh workflow run validate.yml --ref bump/check-exact-versions-v1.0.1
```

Merge the pull request.

On the default branch, dispatch Release. Choose the same `tool`. The workflow creates the tag `<tool>-v<version>` and uploads `<tool>.mjs` and `SHA256SUMS`.

```bash
gh workflow run release.yml --ref main -f tool=check-exact-versions
```

The run stops when that tag already exists or a published release already exists. It does not move an existing tag.

You can still publish by pushing the tag.

```bash
git tag check-exact-versions-v1.0.0 && git push origin check-exact-versions-v1.0.0
```

## Agent skills

`.mise/config.toml` pins `"npm:skills"` at `1.7.2`. That package needs `node` >= 22.20.0. `.mise/config.toml` pins `node` at 24.22.0.

`skills-lock.json` names the copies from [caido/ai-ops](https://github.com/caido/ai-ops). Each `ref` is the commit `skills add` wrote, and the copy is the matching directory under `.agents/skills/`. `playbook-verify-toolshed` is the verification skill under `.agents/skills/`. Each directory under `.agents/skills/` has a symlink of the same name in `.cursor/skills/`.

Add a skill that exists at a commit. `skills install` is `skills add`. The command writes `<commit>` into that skill's `ref` and writes the copy. Symlink `.agents/skills/<name>` to `.cursor/skills/<name>`. `.cursor/skills/<name>` opens that copy. Commit `.agents/skills/`, `.cursor/skills/<name>`, and `skills-lock.json`.

```bash
skills add caido/ai-ops#<commit> --skill <name> -y
```

To move a skill that is already in `skills-lock.json`, run `skills add` with a different `<commit>`. That skill's `skillPath` must exist at that `<commit>`.

`skills update` clones the commit in `ref`. It replaces the copy when `computedHash` or `skillPath` differs from that commit. When they match, `ref` and the copy stay as they are.

```bash
skills update -y
```

## Checks

These commands match the CI jobs. Each one installs dependencies from the lockfile first. `mise run test` also builds, because the tool tests run the built bundles.

- `mise run typecheck` reports type errors.
- `mise run lint` reports lint errors and does not change files.
- `mise run semgrep` reports a runtime `typeof` check under `packages/` and does not change files.
- `mise run build` builds each package.
- `mise run test` builds, then runs the tests.
- `mise run format` reports files that are not formatted and does not change them.
- `mise run format-fix` writes the formatted files.
- `mise exec -- node packages/check-max-lines/dist/check-max-lines.mjs 250` reports a tracked file over 250 lines. `mise run build` writes that bundle first.

The Test plugin job runs one mise scenario per file in `test/plugin` on `windows-latest`, `macos-latest`, and `ubuntu-latest`: list versions, fresh install, an install whose data and cache paths contain a space, `@latest`, `--force` reinstall, upgrade, uninstall, a checksum mismatch, and a missing release. The same job installs `test/fixtures/released-tools` from its lockfile and runs each pinned tool. `test/released-fixture.test.mjs` fails when a tool is missing from that fixture or the fixture is derived from the tool list.

`mise run format` is the CI job. `mise run format-fix` is the local command that writes.

## Repository layout

Plugin files are at the repository root. Workspace packages are under `packages/`.

- `metadata.lua` declares the mise plugin toolshed.
- `hooks/` has the mise backend entry points `backend_install.lua`, `backend_list_versions.lua`, `backend_list_tools.lua`, and `backend_exec_env.lua`.
- `lib/release_tag.lua` splits a published tag into a tool name and a semver version.
- `lib/released_tool.lua` lists tools from published `<tool>-v*` GitHub releases and installs the checksummed release file. `check-pins` stays known for `mise ls-remote` and `mise install` refuses it.
- `packages/shared` is private scanner code. It has no build and it is not released.
- `packages/check-exact-versions`, `packages/check-lockfiles`, `packages/check-max-lines`, and `packages/check-minimum-release-age` are private CLIs. What `check-exact-versions` flags is in [packages/check-exact-versions/README.md](packages/check-exact-versions/README.md). What `check-max-lines` flags is in [packages/check-max-lines/README.md](packages/check-max-lines/README.md). What `check-minimum-release-age` flags is in [packages/check-minimum-release-age/README.md](packages/check-minimum-release-age/README.md).
- `scripts/build-package.mjs` bundles a package.
- `test/fixtures/released-tools` pins every tool. `test/released-fixture.test.mjs` fails when one is missing or the fixture is derived from the tool list.
- `test/plugin` has one mise scenario per file. The Test plugin job runs each file on Windows, macOS, and Linux.
- `test/release-plan.test.ts` and `test/released-tool.test.ts` cover release planning and checksummed installs.
- `test/stage-release.test.ts` drives `scripts/stage-release.sh`, and `.agents/skills/playbook-verify-toolshed/SKILL.md` drives check-exact-versions, check-lockfiles, check-max-lines, check-minimum-release-age, and that script.
- `test/bump-version.test.ts` and `test/open-bump-pr.test.ts` drive the version bump, the branch push, the pull request, and the workflow tool list. `test/validate-status.test.ts` drives the Validate statuses.
