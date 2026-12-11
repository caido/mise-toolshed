import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { repoRoot, run } from "./run.ts";

const script = path.join(repoRoot, "scripts/report-validate-statuses.sh");
const recordDir = path.join(repoRoot, "test/fixtures/record");
const sha = "a".repeat(40);

const results = "success|success|success|success|success|cancelled|skipped|success|failure";

await test("report posts one pull request status per Validate job", async () => {
  const record = await recordFile();
  const result = run("sh", [script], { env: statusEnv(record, results) });
  assert.equal(result.status, 0, result.stderr);
  const lines = recordLines(await readFile(record, "utf8"));
  assert.deepEqual(
    lines.map((line) => [line[5], line[7]]),
    [
      ["state=success", "context=Typecheck"],
      ["state=success", "context=Lint"],
      ["state=success", "context=Semgrep"],
      ["state=success", "context=Build"],
      ["state=success", "context=Test"],
      ["state=failure", "context=Format"],
      ["state=failure", "context=Test plugin"],
      ["state=success", "context=Pins"],
      ["state=failure", "context=Lines"],
    ],
  );
  assert.equal(lines[0]?.[3], `repos/caido/mise-toolshed/statuses/${sha}`);
  assert.equal(lines[0]?.[11], "target_url=https://github.com/caido/mise-toolshed/actions/runs/99");
});

await test("report posts nothing when a job result is unexpected", async () => {
  const record = await recordFile();
  const result = run("sh", [script], {
    env: statusEnv(record, "success|maybe|success|success|success|success|success|success|success"),
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unexpected result: maybe/);
  assert.equal(await readFile(record, "utf8"), "");
});

await test("Validate can be started by hand and reports statuses", async () => {
  const workflow = await readFile(path.join(repoRoot, ".github/workflows/validate.yml"), "utf8");
  assert.match(workflow, /workflow_dispatch: \{\}/);
  assert.match(workflow, /github\.event_name == 'workflow_dispatch'/);
  assert.match(workflow, /sh scripts\/report-validate-statuses\.sh/);
  assert.match(workflow, /statuses: write/);
});

function statusEnv(record: string, jobResults: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: `${recordDir}${path.delimiter}${process.env.PATH ?? ""}`,
    GH_RECORD: record,
    GH_TOKEN: "test-token",
    GITHUB_REPOSITORY: "caido/mise-toolshed",
    GITHUB_SHA: sha,
    GITHUB_SERVER_URL: "https://github.com",
    GITHUB_RUN_ID: "99",
    RESULTS: jobResults,
  };
}

async function recordFile(): Promise<string> {
  const work = await mkdtemp(path.join(tmpdir(), "validate-status-"));
  const record = path.join(work, "gh-record");
  await writeFile(record, "");
  return record;
}

function recordLines(text: string): string[][] {
  return text
    .trimEnd()
    .split("\n")
    .map((line) => line.split("\t"));
}
