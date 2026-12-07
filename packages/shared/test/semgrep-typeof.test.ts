import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { repoRoot, run } from "../../../test/run.ts";

const semgrepTask = path.join(repoRoot, ".mise/tasks/semgrep");

function scan(dir: string | undefined) {
  const args = dir === undefined ? [semgrepTask] : [semgrepTask, dir];
  return run("sh", args, { cwd: repoRoot, env: process.env });
}

test("semgrep allows a type-level typeof and rejects a runtime typeof check", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "semgrep-typeof-"));
  const file = path.join(dir, "sample.ts");
  await writeFile(
    file,
    [
      "export const marker = 1;",
      "export type Marker = typeof marker;",
      "export function takes(value: typeof marker): typeof marker {",
      "  return value;",
      "}",
      "export const list: (typeof marker)[] = [marker];",
      "export const same = marker as typeof marker;",
      "export const box = { a: 1 };",
      "export type Key = keyof typeof box;",
      'export const text = "typeof value";',
      "",
    ].join("\n"),
  );
  const allowed = scan(dir);
  assert.equal(allowed.status, 0, `${allowed.stdout}${allowed.stderr}`);

  await writeFile(
    file,
    [
      "export const kind = typeof 1;",
      "export function isString(value: unknown): boolean {",
      '  return typeof value === "string";',
      "}",
      "",
    ].join("\n"),
  );
  const banned = scan(dir);
  assert.notEqual(banned.status, 0, banned.stdout);
  assert.equal(banned.stdout.includes("no-runtime-typeof"), true, banned.stdout);
  assert.equal(banned.stdout.includes("sample.ts"), true, banned.stdout);

  const scripts = await mkdtemp(path.join(tmpdir(), "semgrep-typeof-mjs-"));
  await writeFile(path.join(scripts, "sample.mjs"), "export const kind = typeof 1;\n");
  const script = scan(scripts);
  assert.notEqual(script.status, 0, script.stdout);
  assert.equal(script.stdout.includes("sample.mjs"), true, script.stdout);
});

test("semgrep reports no runtime typeof check under packages", () => {
  const result = scan(undefined);
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
});
