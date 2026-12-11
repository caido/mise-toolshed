import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { parseMergedPulls, parsePullMergeSha } from "../scripts/select-bump-pull.ts";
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
  assert.deepEqual(parsePullMergeSha({ merge_commit_sha: null }), {
    kind: "reject",
    message: "merge commit is missing",
  });
  assert.deepEqual(parsePullMergeSha({ merge_commit_sha: "A".repeat(40) }), {
    kind: "sha",
    sha: "a".repeat(40),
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
  const result = run("sh", [planScript, "resolve"], {
    env: planEnv(output, record, {
      HEAD_REF: "feature/docs",
      BASE_REF: "main",
      PR_NUMBER: "4",
    }),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /pull request 4 releases nothing/);
  assert.equal(await readFile(output, "utf8"), "action=skip\n");
  assert.equal(await readFile(record, "utf8"), "");
});

await test("a merged bump pull request reads the pull request merge commit", async () => {
  const version = packageVersion();
  const sha = "a".repeat(40);
  const { output, record } = await outputFiles();
  const resolved = run("sh", [planScript, "resolve"], {
    env: planEnv(output, record, {
      HEAD_REF: `bump/check-exact-versions-v${version}`,
      BASE_REF: "main",
      PR_NUMBER: "12",
      GH_PULL_JSON: JSON.stringify({ merge_commit_sha: sha }),
    }),
  });
  assert.equal(resolved.status, 0, resolved.stderr);
  assert.equal(
    await readFile(output, "utf8"),
    `action=ready\ntool=check-exact-versions\nversion=${version}\nsha=${sha}\n`,
  );
  assert.deepEqual(recordLines(await readFile(record, "utf8")), [
    ["api", "repos/caido/mise-toolshed/pulls/12"],
  ]);

  await writeFile(output, "");
  await writeFile(record, "");
  const confirmed = run("sh", [planScript, "confirm"], {
    env: planEnv(output, record, {
      TOOL: "check-exact-versions",
      BRANCH_VERSION: version,
    }),
  });
  assert.equal(confirmed.status, 0, confirmed.stderr);
  const tag = `check-exact-versions-v${version}`;
  assert.equal(
    await readFile(output, "utf8"),
    `action=publish\ntool=check-exact-versions\ntag=${tag}\n`,
  );
});

await test("a bump pull request without a merge commit fails", async () => {
  const { output, record } = await outputFiles();
  const result = run("sh", [planScript, "resolve"], {
    env: planEnv(output, record, {
      HEAD_REF: "bump/check-exact-versions-v1.0.0",
      BASE_REF: "main",
      PR_NUMBER: "12",
    }),
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /merge commit is missing/);
  assert.equal(await readFile(output, "utf8"), "");
});

await test("a bump branch whose version does not match package.json fails", async () => {
  const { output, record } = await outputFiles();
  const result = run("sh", [planScript, "confirm"], {
    env: planEnv(output, record, {
      TOOL: "check-exact-versions",
      BRANCH_VERSION: "9.9.9",
    }),
  });
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /branch bump\/check-exact-versions-v9\.9\.9 does not match packages\/check-exact-versions\/package\.json/,
  );
  assert.equal(await readFile(output, "utf8"), "");
  assert.equal(await readFile(record, "utf8"), "");
});

await test("a bump pull request into another branch releases nothing and does not call gh", async () => {
  const { output } = await outputFiles();
  const result = run("sh", [planScript, "resolve"], {
    env: {
      ...process.env,
      PATH: `${refuseDir}${path.delimiter}${process.env.PATH ?? ""}`,
      GITHUB_OUTPUT: output,
      GITHUB_REPOSITORY: "caido/mise-toolshed",
      DEFAULT_BRANCH: "main",
      HEAD_REF: "bump/check-exact-versions-v1.0.0",
      BASE_REF: "feature",
      PR_NUMBER: "8",
      GH_TOKEN: "test-token",
    },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /pull request 8 releases nothing/);
  assert.doesNotMatch(result.stderr, /gh invoked/);
  assert.equal(await readFile(output, "utf8"), "action=skip\n");
});

await test("the release workflow publishes a merged bump and still publishes a tag push", async () => {
  const workflow = await readFile(path.join(repoRoot, ".github/workflows/release.yml"), "utf8");
  assert.match(workflow, /types: \[opened, synchronize, reopened, closed\]/);
  assert.match(workflow, /sh scripts\/plan-merged-release\.sh resolve/);
  const plan = workflow.slice(workflow.indexOf("name: Plan release"));
  const installAt = plan.indexOf("pnpm install --frozen-lockfile");
  const resolveAt = plan.indexOf("plan-merged-release.sh resolve");
  assert.ok(installAt >= 0 && installAt < resolveAt, plan);
  assert.match(workflow, /sh scripts\/plan-merged-release\.sh confirm/);
  assert.match(workflow, /sh scripts\/export-release-plan\.sh/);
  assert.match(workflow, /github\.event_name != 'push'/);
  assert.match(workflow, /github\.event\.pull_request\.merged == true/);
  assert.match(workflow, /format\('release-merge-\{0\}', github\.event\.pull_request\.number\)/);
  assert.match(
    workflow,
    /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' && github\.event\.action != 'closed' \}\}/,
  );
  assert.doesNotMatch(workflow, /branches:\n {4}- main/);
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
