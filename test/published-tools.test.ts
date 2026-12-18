import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { repoRoot, run } from "./run.ts";
import { startMirror } from "./support/release-mirror.mjs";

function sha256(body: string): string {
  return createHash("sha256").update(body).digest("hex");
}

function bundleBody(tool: string, version: string): string {
  return `#!/usr/bin/env node
if (process.argv.length === 3 && process.argv[2] === "--version") {
  process.stdout.write("${version}\\n");
  process.exit(0);
}
process.stderr.write("usage: ${tool} --version\\n");
process.exit(1);
`;
}

await test("a tool that exists only as a published release is listed and installs", async (t) => {
  const mise = spawnSync("mise", ["--version"], { encoding: "utf8" });
  assert.equal(mise.status, 0, "mise is required on PATH");
  const pluginSource = await readFile(path.join(repoRoot, "lib/released_tool.lua"), "utf8");
  assert.equal(pluginSource.includes("release-only"), false);

  const work = await mkdtemp(path.join(tmpdir(), "published-tools-"));
  t.after(() => rm(work, { recursive: true, force: true }));

  const releases = [
    {
      tag_name: "release-only-v1-v2",
      draft: false,
      prerelease: false,
      published_at: "2026-12-04T00:00:00Z",
    },
    {
      tag_name: "release-only-v1.0.0+build-v2",
      draft: false,
      prerelease: false,
      published_at: "2026-11-03T00:00:00Z",
    },
    {
      tag_name: "prerelease-only-v1.0.0",
      draft: false,
      prerelease: true,
      published_at: "2026-12-03T00:00:00Z",
    },
    {
      tag_name: "draft-only-v1.0.0",
      draft: true,
      prerelease: false,
      published_at: "2026-12-02T00:00:00Z",
    },
    {
      tag_name: "release-only-v1.1.0",
      draft: false,
      prerelease: false,
      published_at: "2026-11-02T00:00:00Z",
    },
    {
      tag_name: "release-only-v1.0.0",
      draft: false,
      prerelease: false,
      published_at: "2026-11-01T00:00:00Z",
    },
    {
      tag_name: "check-exact-versions-v1.0.0",
      draft: false,
      prerelease: false,
      published_at: "2026-10-01T00:00:00Z",
    },
  ];
  await writeFile(path.join(work, "releases.json"), `${JSON.stringify(releases)}\n`);
  await writeFile(
    path.join(work, "check-pins-releases.json"),
    `${JSON.stringify([{ tag_name: "check-pins-v1.0.0", draft: false, prerelease: false, published_at: "2024-01-01T00:00:00Z" }])}\n`,
  );

  const body = bundleBody("release-only", "1.0.0");
  const assetDir = path.join(work, "release-only", "1.0.0");
  await mkdir(assetDir, { recursive: true });
  await writeFile(path.join(assetDir, "release-only.mjs"), body);
  await chmod(path.join(assetDir, "release-only.mjs"), 0o755);
  await writeFile(path.join(assetDir, "SHA256SUMS"), `${sha256(body)}  release-only.mjs\n`);
  await writeFile(
    path.join(work, "release-only", "index.json"),
    `${JSON.stringify({
      versions: [
        { version: "1.0.0", created_at: "2026-11-01T00:00:00Z" },
        { version: "2.0.0", created_at: "2026-12-01T00:00:00Z" },
      ],
    })}\n`,
  );

  const mirror = await startMirror(work);
  t.after(() => mirror.close());

  const home = path.join(work, "home");
  const project = path.join(home, "project");
  await mkdir(path.join(home, "data"), { recursive: true });
  await mkdir(path.join(home, "cache"), { recursive: true });
  await mkdir(path.join(home, "config"), { recursive: true });
  await mkdir(path.join(home, "state"), { recursive: true });
  await mkdir(project, { recursive: true });
  const miseEnv: NodeJS.ProcessEnv = {
    ...process.env,
    MISE_DATA_DIR: path.join(home, "data"),
    MISE_CACHE_DIR: path.join(home, "cache"),
    MISE_CONFIG_DIR: path.join(home, "config"),
    MISE_STATE_DIR: path.join(home, "state"),
    MISE_GLOBAL_CONFIG_FILE: path.join(home, "config/config.toml"),
    MISE_SYSTEM_CONFIG_FILE: path.join(home, "config/system.toml"),
    MISE_YES: "1",
    TOOLSHED_RELEASES_URL: `${mirror.url}/releases.json`,
    MISE_GITHUB_TOKEN: "bogus",
    GITHUB_API_TOKEN: "bogus",
    GITHUB_TOKEN: "bogus",
    GH_TOKEN: "bogus",
  };
  await writeFile(miseEnv.MISE_GLOBAL_CONFIG_FILE ?? "", "");
  await writeFile(miseEnv.MISE_SYSTEM_CONFIG_FILE ?? "", "");
  await writeFile(
    path.join(project, "mise.toml"),
    `[tools]\n"toolshed:release-only" = { version = "1.0.0", mirror = "${mirror.url}" }\n`,
  );
  const linked = run("mise", ["plugin", "link", "--force", "toolshed", repoRoot], {
    cwd: project,
    env: miseEnv,
  });
  assert.equal(linked.status, 0, linked.stderr);

  const mirrorListed = run("mise", ["ls-remote", "toolshed:release-only"], {
    cwd: project,
    env: miseEnv,
  });
  assert.equal(mirrorListed.status, 0, mirrorListed.stderr);
  assert.equal(mirrorListed.stdout, "1.0.0\n2.0.0\n");

  await writeFile(
    path.join(project, "mise.toml"),
    `[tools]\n"toolshed:release-only" = { version = "1.0.0", releases_url = "${mirror.url}/releases.json", mirror = "${mirror.url}" }\n`,
  );
  const releaseListed = run("mise", ["ls-remote", "toolshed:release-only"], {
    cwd: project,
    env: miseEnv,
  });
  assert.equal(releaseListed.status, 0, releaseListed.stderr);
  assert.equal(releaseListed.stdout, "1.0.0\n1.1.0\n1.0.0+build-v2\n");

  const unknown = run("mise", ["ls-remote", "toolshed:not-a-tool"], {
    cwd: project,
    env: miseEnv,
  });
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /unknown tool: not-a-tool/);

  await writeFile(
    path.join(project, "mise.toml"),
    `[tools]\n"toolshed:not-a-tool" = { version = "1.0.0", mirror = "${mirror.url}" }\n`,
  );
  const mirroredUnknown = run("mise", ["ls-remote", "toolshed:not-a-tool"], {
    cwd: project,
    env: miseEnv,
  });
  assert.notEqual(mirroredUnknown.status, 0);
  assert.match(mirroredUnknown.stderr, /unknown tool: not-a-tool/);
  await writeFile(
    path.join(project, "mise.toml"),
    `[tools]\n"toolshed:release-only" = { version = "1.0.0", releases_url = "${mirror.url}/releases.json", mirror = "${mirror.url}" }\n`,
  );

  const legacy = run("mise", ["ls-remote", "toolshed:check-pins"], {
    cwd: project,
    env: miseEnv,
  });
  assert.equal(legacy.status, 0, legacy.stderr);
  assert.equal(legacy.stdout, "");

  const missingVersion = run("mise", ["install", "toolshed:release-only@9.9.9"], {
    cwd: project,
    env: miseEnv,
  });
  assert.notEqual(missingVersion.status, 0);
  assert.match(missingVersion.stderr, /no release for release-only 9\.9\.9: HTTP \d+/);

  const installed = run("mise", ["install", "toolshed:release-only@1.0.0"], {
    cwd: project,
    env: miseEnv,
  });
  assert.equal(installed.status, 0, installed.stderr);
  const where = run("mise", ["where", "toolshed:release-only"], {
    cwd: project,
    env: miseEnv,
  });
  assert.equal(where.status, 0, where.stderr);
  const bin = path.join(where.stdout.trim(), "bin", "release-only");
  await access(bin, constants.X_OK);
  const version = run("mise", ["exec", "--", "release-only", "--version"], {
    cwd: project,
    env: miseEnv,
  });
  assert.equal(version.status, 0, version.stderr);
  assert.equal(version.stdout.trim(), "1.0.0");

  await writeFile(
    path.join(project, "mise.toml"),
    `[tools]\n"toolshed:not-a-tool" = "1.0.0"\n"toolshed:check-pins" = { version = "1.0.0", releases_url = "${mirror.url}/check-pins-releases.json" }\n`,
  );
  const missing = run("mise", ["install", "toolshed:not-a-tool@1.0.0"], {
    cwd: project,
    env: miseEnv,
  });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /unknown tool: not-a-tool/);

  const refused = run("mise", ["install", "toolshed:check-pins@1.0.0"], {
    cwd: project,
    env: miseEnv,
  });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /check-pins is not installable/);
});
