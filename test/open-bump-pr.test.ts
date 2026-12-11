import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { repoRoot, run } from "./run.ts";

const bumpScript = path.join(repoRoot, "scripts/bump-version.sh");
const openScript = path.join(repoRoot, "scripts/open-bump-pr.sh");
const recordDir = path.join(repoRoot, "test/fixtures/record");
const refuseDir = path.join(repoRoot, "test/fixtures/refuse");
const sourceManifest = path.join(repoRoot, "packages/check-exact-versions/package.json");
const tool = "check-exact-versions";

await test("open-bump-pr creates a pull request for the bump branch", async () => {
  const work = await gitPackage();
  const bumped = run("sh", [bumpScript, work, tool, "patch"], { cwd: work, env: process.env });
  assert.equal(bumped.status, 0, bumped.stderr);
  const record = path.join(work, "gh-record");
  await writeFile(record, "");

  const opened = run("sh", [openScript], {
    cwd: work,
    env: openEnv(record, {}),
  });
  assert.equal(opened.status, 0, opened.stderr);
  assert.equal(opened.stdout, "opened bump/check-exact-versions-v1.0.1\n");
  assert.deepEqual(recordLines(await readFile(record, "utf8")), [
    [
      "pr",
      "create",
      "--repo",
      "caido/mise-toolshed",
      "--base",
      "main",
      "--head",
      "bump/check-exact-versions-v1.0.1",
      "--title",
      "Bump check-exact-versions to 1.0.1",
      "--body",
      "Bump check-exact-versions to 1.0.1.",
    ],
  ]);
});

await test("open-bump-pr does not report success when pull request creation fails", async () => {
  const work = await gitPackage();
  const bumped = run("sh", [bumpScript, work, tool, "patch"], { cwd: work, env: process.env });
  assert.equal(bumped.status, 0, bumped.stderr);
  const record = path.join(work, "gh-record");
  await writeFile(record, "");

  const failed = run("sh", [openScript], {
    cwd: work,
    env: openEnv(record, { GH_PR_FAIL: "1" }),
  });
  assert.notEqual(failed.status, 0);
  assert.equal(failed.stdout, "");
  assert.match(failed.stderr, /not permitted to create or approve pull requests/);
});

await test("open-bump-pr refuses a dispatch that is not on the default branch", async () => {
  const work = await gitPackage();
  const result = run("sh", [openScript], {
    cwd: work,
    env: {
      ...process.env,
      PATH: `${refuseDir}${path.delimiter}${process.env.PATH ?? ""}`,
      TOOL: tool,
      DEFAULT_BRANCH: "main",
      GITHUB_REF: "refs/heads/feature",
      GITHUB_REPOSITORY: "caido/mise-toolshed",
      GH_TOKEN: "dummy-token",
    },
  });
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /refusing dispatch from refs\/heads\/feature/);
  assert.doesNotMatch(result.stderr, /gh invoked/);
});

await test("the bump workflow opens the pull request with the default token", async () => {
  const workflow = await readFile(
    path.join(repoRoot, ".github/workflows/bump-version.yml"),
    "utf8",
  );
  assert.match(workflow, /pull-requests: write/);
  assert.match(workflow, /sh scripts\/open-bump-pr\.sh/);
  assert.match(workflow, /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.doesNotMatch(workflow, /secrets\./);
});

function openEnv(record: string, extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: `${recordDir}${path.delimiter}${process.env.PATH ?? ""}`,
    GH_RECORD: record,
    TOOL: tool,
    DEFAULT_BRANCH: "main",
    GITHUB_REF: "refs/heads/main",
    GITHUB_REPOSITORY: "caido/mise-toolshed",
    GH_TOKEN: "dummy-token",
    ...extra,
  };
}

async function gitPackage(): Promise<string> {
  const work = await mkdtemp(path.join(tmpdir(), "open-bump-"));
  execFileSync("git", ["init", "-b", "main", work], { stdio: "ignore" });
  execFileSync("git", ["-C", work, "config", "user.name", "Test"], { stdio: "ignore" });
  execFileSync("git", ["-C", work, "config", "user.email", "test@example.com"], {
    stdio: "ignore",
  });
  const manifest = path.join(work, "packages", tool, "package.json");
  await mkdir(path.dirname(manifest), { recursive: true });
  await writeFile(manifest, await readFile(sourceManifest, "utf8"));
  execFileSync("git", ["-C", work, "add", "--", `packages/${tool}/package.json`], {
    stdio: "ignore",
  });
  execFileSync("git", ["-C", work, "commit", "-m", "initial"], { stdio: "ignore" });
  return work;
}

function recordLines(text: string): string[][] {
  return text
    .trimEnd()
    .split("\n")
    .map((line) => line.split("\t"));
}
