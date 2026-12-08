import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { repoRoot, run } from "../../../test/run.ts";

const semgrepTask = path.join(repoRoot, ".mise/tasks/semgrep");

// One semgrep process on a busy CI runner can outlast vitest's 5s default.
// spawnSync blocks the event loop, so the default timer fires only after the scan returns.
const semgrepScanTimeoutMs = 30_000;

function scan(dir: string | undefined) {
  const args = dir === undefined ? [semgrepTask] : [semgrepTask, dir];
  return run("sh", args, { cwd: repoRoot, env: process.env });
}

test(
  "semgrep allows a type-level typeof and rejects a runtime typeof check",
  async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "semgrep-typeof-"));
    await writeFile(
      path.join(dir, "type-level.ts"),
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
    await writeFile(
      path.join(dir, "type-level.mts"),
      ["export const marker = 1;", "export type Marker = typeof marker;", ""].join("\n"),
    );
    await writeFile(
      path.join(dir, "runtime.ts"),
      [
        "export const kind = typeof 1;",
        "export function isString(value: unknown): boolean {",
        '  return typeof value === "string";',
        "}",
        "",
      ].join("\n"),
    );
    await writeFile(path.join(dir, "runtime.mjs"), "export const kind = typeof 1;\n");
    await writeFile(path.join(dir, "runtime.mts"), "export const kind = typeof 1;\n");
    await writeFile(path.join(dir, "runtime.cts"), "export const kind = typeof 1;\n");

    const banned = scan(dir);
    const output = `${banned.stdout}${banned.stderr}`;
    assert.notEqual(banned.status, 0, output);
    assert.equal(output.includes("no-runtime-typeof"), true, output);
    assert.equal(output.includes("runtime.ts"), true, output);
    assert.equal(output.includes("runtime.mjs"), true, output);
    assert.equal(output.includes("runtime.mts"), true, output);
    assert.equal(output.includes("runtime.cts"), true, output);
    assert.equal(output.includes("type-level.ts"), false, output);
    assert.equal(output.includes("type-level.mts"), false, output);
  },
  semgrepScanTimeoutMs,
);

test(
  "semgrep reports no runtime typeof check under packages",
  () => {
    const result = scan(undefined);
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  },
  semgrepScanTimeoutMs,
);
