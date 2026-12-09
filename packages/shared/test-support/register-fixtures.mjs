import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test as base } from "vitest";
import { z } from "zod";

const pendingIssues = new Set(["NON-139", "NON-142", "NON-135"]);
const canDenyRead = process.platform !== "win32" && process.getuid?.() !== 0;

export const test = base.extend({
  fixtureDir: async ({ task: _task }, use) => {
    const dir = await mkdtemp(path.join(tmpdir(), "toolshed-fixture-"));
    try {
      await use(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
});

export function fixtureTestOptions(item, readsCanBeDenied = canDenyRead) {
  const options = item.pending === undefined ? {} : { todo: true };
  if (Object.keys(item.mode ?? {}).length > 0 && !readsCanBeDenied) {
    options.skip = "cannot deny file reads for this user or platform";
  }
  return options;
}

const fixtureCase = z.object({
  name: z.string().min(1),
  pending: z.string().optional(),
  files: z.record(z.string(), z.string()),
  mode: z.record(z.string(), z.literal(0)).optional(),
  status: z.union([z.literal(0), z.literal(1)]),
  stdout: z.string().optional(),
  stderr: z.string(),
  args: z.array(z.string()).optional(),
});

function parseFixtureCase(item) {
  const parsed = fixtureCase.parse(item);
  assert.equal(parsed.pending === undefined || pendingIssues.has(parsed.pending), true);
  if (parsed.pending !== undefined) {
    assert.equal(parsed.name.startsWith(`pending ${parsed.pending}:`), true);
  }
  // Zod's record output drops an own "__proto__" key and does not check its value.
  parseOwnProto(item.files, z.string());
  if (item.mode !== undefined) parseOwnProto(item.mode, z.literal(0));
  for (const rel of Object.keys(item.files)) {
    assert.equal(safeRelative(rel), true, rel);
  }
  for (const rel of Object.keys(item.mode ?? {})) {
    assert.equal(Object.hasOwn(item.files, rel), true, rel);
  }
  return item;
}

function parseOwnProto(record, schema) {
  const descriptor = Object.getOwnPropertyDescriptor(record, "__proto__");
  if (descriptor === undefined) return;
  schema.parse(descriptor.value);
}

function safeRelative(rel) {
  if (rel.length === 0 || path.isAbsolute(rel)) return false;
  const parts = rel.split("/");
  return parts.every((part) => part.length > 0 && part !== "." && part !== "..");
}

async function scanIn(fixtureDir, command, item) {
  for (const [rel, text] of Object.entries(item.files)) {
    const full = path.join(fixtureDir, rel);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, text);
    if (item.mode?.[rel] === 0) await chmod(full, 0);
  }
  const result = spawnSync(process.execPath, [...command, ...(item.args ?? [])], {
    cwd: fixtureDir,
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function assertResult(item, result) {
  assert.equal(result.stderr, item.stderr);
  assert.equal(result.status, item.status, result.stdout + result.stderr);
  if (item.stdout !== undefined) assert.equal(result.stdout, item.stdout);
}

export function getCases(directory) {
  const names = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const cases = [];
  for (const name of names) {
    const parsed = JSON.parse(readFileSync(path.join(directory, name), "utf8"));
    for (const item of parsed) cases.push(item);
  }
  return cases;
}

export function registerFixtures(command, cases) {
  const names = new Set();
  for (const item of cases) {
    const parsed = parseFixtureCase(item);
    assert.equal(names.has(parsed.name), false, parsed.name);
    names.add(parsed.name);
    const options = fixtureTestOptions(parsed);
    if (Object.hasOwn(options, "skip")) {
      const reason = options.skip;
      test(parsed.name, ({ skip }) => {
        skip(reason);
      });
    } else if (options.todo) {
      test.todo(parsed.name);
    } else {
      test(parsed.name, async ({ fixtureDir }) => {
        assertResult(parsed, await scanIn(fixtureDir, command, parsed));
      });
    }
  }
}
