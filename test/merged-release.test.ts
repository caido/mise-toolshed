import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { parseMergedPulls } from "../scripts/select-bump-pull.ts";
import { repoRoot, run } from "./run.ts";

const planScript = path.join(repoRoot, "scripts/plan-merged-release.sh");
const selectScript = path.join(repoRoot, "scripts/select-bump-pull.ts");
const recordDir = path.join(repoRoot, "test/fixtures/record");
const refuseDir = path.join(repoRoot, "test/fixtures/refuse");

await test("parseMergedPulls skips other branches and publishes one bump branch", () => {
  assert.deepEqual(parseMergedPulls([], "main"), { kind: "skip" });
  assert.deepEqual(
    parseMergedPulls(
      [
        pull("feature/docs", "main", "2026-12-11T00:00:00Z"),
        pull("bump/not-a-version", "main", "2026-12-11T00:00:00Z"),
      ],
      "main",
    ),
    { kind: "skip" },
  );
  assert.deepEqual(
    parseMergedPulls([pull("bump/check-exact-versions-v1.2.3", "main", null)], "main"),
    { kind: "skip" },
  );
  assert.deepEqual(
    parseMergedPulls(
      [pull("bump/check-exact-versions-v1.2.3", "feature", "2026-12-11T00:00:00Z")],
      "main",
    ),
    { kind: "skip" },
  );
  assert.deepEqual(
    parseMergedPulls(
      [pull("bump/check-exact-versions-v1.2.3", "main", "2026-12-11T00:00:00Z")],
      "main",
    ),
    { kind: "publish", tool: "check-exact-versions", version: "1.2.3" },
  );
  assert.deepEqual(
    parseMergedPulls(
      [
        pull("bump/check-exact-versions-v1.2.3", "main", "2026-12-11T00:00:00Z"),
        pull("feature/docs", "main", "2026-12-11T00:00:00Z"),
      ],
      "main",
    ),
    { kind: "reject", message: "multiple pull requests for one commit" },
  );
  assert.deepEqual(parseMergedPulls({ message: "nope" }, "main"), {
    kind: "reject",
    message: "invalid pull list",
  });
});

await test("select-bump-pull reads the pull list on stdin", () => {
  const skip = spawnSync("node", [selectScript], {
    input: "[]",
    encoding: "utf8",
    env: { ...process.env, DEFAULT_BRANCH: "main" },
  });
  assert.equal(skip.status, 0, skip.stderr);
  assert.equal(skip.stdout, "skip\n");

  const missing = spawnSync("node", [selectScript], {
    input: "[]",
    encoding: "utf8",
    env: process.env,
  });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /DEFAULT_BRANCH is required/);
});

await test("a merged non-bump pull request releases nothing", async () => {
  const { output, record } = await outputFiles();
  const result = run("sh", [planScript], {
    env: planEnv(output, record, {
      GH_COMMIT_PULLS: JSON.stringify([pull("feature/docs", "main", "2026-12-11T00:00:00Z")]),
    }),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /publishing nothing/);
  assert.equal(await readFile(output, "utf8"), "action=skip\n");
  assert.deepEqual(recordLines(await readFile(record, "utf8")), [
    ["api", "repos/caido/mise-toolshed/commits/abc123/pulls"],
  ]);
});

await test("a merged bump pull request plans the package tag", async () => {
  const version = packageVersion();
  const tag = `check-exact-versions-v${version}`;
  const { output, record } = await outputFiles();
  const result = run("sh", [planScript], {
    env: planEnv(output, record, {
      GH_COMMIT_PULLS: JSON.stringify([
        pull(`bump/check-exact-versions-v${version}`, "main", "2026-12-11T00:00:00Z"),
      ]),
    }),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    await readFile(output, "utf8"),
    `action=publish\ntool=check-exact-versions\ntag=${tag}\n`,
  );
  assert.deepEqual(recordLines(await readFile(record, "utf8")), [
    ["api", "repos/caido/mise-toolshed/commits/abc123/pulls"],
    ["api", `repos/caido/mise-toolshed/git/ref/tags/${tag}`],
    ["release", "view", tag, "--json", "isDraft", "--jq", ".isDraft"],
  ]);
});

await test("a bump branch whose version does not match package.json fails", async () => {
  const { output, record } = await outputFiles();
  const result = run("sh", [planScript], {
    env: planEnv(output, record, {
      GH_COMMIT_PULLS: JSON.stringify([
        pull("bump/check-exact-versions-v9.9.9", "main", "2026-12-11T00:00:00Z"),
      ]),
    }),
  });
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /branch bump\/check-exact-versions-v9\.9\.9 does not match packages\/check-exact-versions\/package\.json/,
  );
  assert.equal(await readFile(output, "utf8"), "");
  assert.deepEqual(recordLines(await readFile(record, "utf8")), [
    ["api", "repos/caido/mise-toolshed/commits/abc123/pulls"],
  ]);
});

await test("a push that is not the default branch releases nothing and does not call gh", async () => {
  const { output } = await outputFiles();
  const result = run("sh", [planScript], {
    env: {
      ...process.env,
      PATH: `${refuseDir}${path.delimiter}${process.env.PATH ?? ""}`,
      GITHUB_OUTPUT: output,
      GITHUB_SHA: "abc123",
      GITHUB_REPOSITORY: "caido/mise-toolshed",
      DEFAULT_BRANCH: "main",
      GITHUB_REF: "refs/heads/feature",
      GH_TOKEN: "test-token",
    },
  });
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /refusing release from refs\/heads\/feature; default branch is main/);
  assert.doesNotMatch(result.stderr, /gh invoked/);
  assert.equal(await readFile(output, "utf8"), "");
});

await test("the release workflow publishes a merged bump on the default branch and still publishes a tag push", async () => {
  const workflow = await readFile(path.join(repoRoot, ".github/workflows/release.yml"), "utf8");
  assert.match(workflow, /branches:\n\s+- main/);
  assert.match(workflow, /sh scripts\/plan-merged-release\.sh/);
  assert.match(workflow, /sh scripts\/export-release-plan\.sh/);
  assert.match(
    workflow,
    /startsWith\(github\.ref, 'refs\/tags\/'\)[\s\S]*sh scripts\/export-release-plan\.sh/,
  );
  assert.match(
    workflow,
    /github\.event_name == 'workflow_dispatch' \|\| \(github\.event_name == 'push' && startsWith\(github\.ref, 'refs\/heads\/'\)\)/,
  );
  assert.doesNotMatch(workflow, /workflow_dispatch:[\s\S]*workflow_run:/);
});

function pull(head: string, base: string, mergedAt: string | null): unknown {
  return {
    head: { ref: head },
    base: { ref: base },
    merged_at: mergedAt,
  };
}

function packageVersion(): string {
  const version = run(
    "node",
    [
      path.join(repoRoot, "scripts/read-package-version.ts"),
      path.join(repoRoot, "packages/check-exact-versions/package.json"),
    ],
    { env: process.env },
  );
  assert.equal(version.status, 0, version.stderr);
  return version.stdout;
}

function planEnv(output: string, record: string, extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: `${recordDir}${path.delimiter}${process.env.PATH ?? ""}`,
    GH_RECORD: record,
    GITHUB_OUTPUT: output,
    GITHUB_SHA: "abc123",
    GITHUB_REPOSITORY: "caido/mise-toolshed",
    DEFAULT_BRANCH: "main",
    GITHUB_REF: "refs/heads/main",
    GH_TOKEN: "test-token",
    ...extra,
  };
}

async function outputFiles(): Promise<{ output: string; record: string }> {
  const work = await mkdtemp(path.join(tmpdir(), "merged-release-"));
  const output = path.join(work, "github-output");
  const record = path.join(work, "gh-record");
  await writeFile(output, "");
  await writeFile(record, "");
  return { output, record };
}

function recordLines(text: string): string[][] {
  if (text.trim() === "") return [];
  return text
    .trimEnd()
    .split("\n")
    .map((line) => line.split("\t"));
}
