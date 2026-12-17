import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { isGlobMatch, parseGlob } from "../src/glob-pattern.ts";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = path.join(packageRoot, "dist", "check-max-lines.mjs");
const over = "line\nline\nline\n";

function git(cwd: string, args: readonly string[]): void {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

async function withRepo(
  files: Readonly<Record<string, string>>,
  body: (root: string) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(path.join(tmpdir(), "check-max-lines-"));
  try {
    git(root, ["init", "-b", "main"]);
    for (const [relativePath, text] of Object.entries(files)) {
      const full = path.join(root, relativePath);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, text);
    }
    const tracked = Object.keys(files);
    if (tracked.length > 0) git(root, ["add", "--", ...tracked]);
    await body(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function run(cwd: string, args: readonly string[]) {
  return spawnSync(process.execPath, [bundle, ...args], { cwd, encoding: "utf8" });
}

function expectStdout(input: {
  cwd: string;
  args: readonly string[];
  status: number;
  stdout: string;
}): void {
  const result = run(input.cwd, input.args);
  assert.equal(result.status, input.status, result.stdout + result.stderr);
  assert.equal(result.stdout, input.stdout);
  assert.equal(result.stderr, "");
}

test("a file that contains a NUL byte is skipped", async () => {
  await withRepo(
    { "assets/logo.bin": "\0\0\n\n\n", "assets/logo.png": over, "src/app.ts": over },
    async (root) => {
      expectStdout({
        cwd: root,
        args: ["2"],
        status: 1,
        stdout: "assets/logo.png:3: 3 lines exceed limit 2\nsrc/app.ts:3: 3 lines exceed limit 2\n",
      });
    },
  );
});

test("an include glob still skips a file that contains a NUL byte", async () => {
  await withRepo({ "assets/logo.bin": "\0\0\n\n\n", "src/app.ts": over }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["2", "--include", "**/*"],
      status: 1,
      stdout: "src/app.ts:3: 3 lines exceed limit 2\n",
    });
  });
});

test("exclude globs skip matching tracked files", async () => {
  await withRepo(
    { "README.md": over, "docs/guide.md": over, "src/app.ts": over, "notes.MD": over },
    async (root) => {
      expectStdout({
        cwd: root,
        args: ["2", "--exclude", "*.md", "--exclude", "src/app.ts"],
        status: 1,
        stdout: "notes.MD:3: 3 lines exceed limit 2\n",
      });
    },
  );
});

test("include globs keep matching files and exclude wins", async () => {
  await withRepo(
    {
      "app.ts": over,
      "src/app.ts": over,
      "src/nested/app.ts": over,
      "src/skip.ts": over,
      "src/app.test.ts": over,
    },
    async (root) => {
      expectStdout({
        cwd: root,
        args: ["2", "--include", "src/*.ts"],
        status: 1,
        stdout:
          "src/app.test.ts:3: 3 lines exceed limit 2\nsrc/app.ts:3: 3 lines exceed limit 2\nsrc/skip.ts:3: 3 lines exceed limit 2\n",
      });
      expectStdout({
        cwd: root,
        args: ["2", "--include", "src/**/*.ts", "--exclude", "src/skip.ts"],
        status: 1,
        stdout:
          "src/app.test.ts:3: 3 lines exceed limit 2\nsrc/app.ts:3: 3 lines exceed limit 2\nsrc/nested/app.ts:3: 3 lines exceed limit 2\n",
      });
      expectStdout({
        cwd: root,
        args: ["2"],
        status: 1,
        stdout:
          "app.ts:3: 3 lines exceed limit 2\nsrc/app.ts:3: 3 lines exceed limit 2\nsrc/nested/app.ts:3: 3 lines exceed limit 2\nsrc/skip.ts:3: 3 lines exceed limit 2\n",
      });
    },
  );
});

test("repeated include globs match any of them", async () => {
  await withRepo({ "src/app.ts": over, "lib/app.vue": over, "README.md": over }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["--include", "src/**/*.ts", "2", "--include", "*.vue"],
      status: 1,
      stdout: "lib/app.vue:3: 3 lines exceed limit 2\nsrc/app.ts:3: 3 lines exceed limit 2\n",
    });
  });
});

test("a repeated star glob matches only the basename that fits", async () => {
  const missed = `${"a".repeat(32)}.ts`;
  const matched = `${"a".repeat(32)}b.ts`;
  const pattern = `${"*a".repeat(16)}b.ts`;
  const parsed = parseGlob(pattern);
  assert.ok(parsed);
  assert.equal(isGlobMatch(missed, parsed), false);
  assert.equal(isGlobMatch(matched, parsed), true);
  await withRepo({ [missed]: over, [matched]: over }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["2", "--include", pattern],
      status: 1,
      stdout: `${matched}:3: 3 lines exceed limit 2\n`,
    });
  });
});

test("repeated leading slashes match the same path as one leading slash", async () => {
  await withRepo({ "src/app.ts": over, "lib/app.ts": over }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["2", "--include", "//src/*.ts"],
      status: 1,
      stdout: "src/app.ts:3: 3 lines exceed limit 2\n",
    });
  });
});

test("repeated double-star segments match one nested file", async () => {
  const nested = `${"dir/".repeat(8)}file.ts`;
  const other = `${"dir/".repeat(8)}other.ts`;
  const pattern = `${"**/".repeat(8)}file.ts`;
  await withRepo({ [nested]: over, [other]: over }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["2", "--include", pattern],
      status: 1,
      stdout: `${nested}:3: 3 lines exceed limit 2\n`,
    });
  });
});

test("a glob matches one character, a literal brace, or an escaped star", async () => {
  await withRepo(
    {
      "src/ab.ts": over,
      "src/abc.ts": over,
      "src/a.ts": over,
      "src/{a,b}.ts": over,
      "src/a*.ts": over,
      "src/aX.ts": over,
    },
    async (root) => {
      expectStdout({
        cwd: root,
        args: ["2", "--include", "src/a?.ts"],
        status: 1,
        stdout:
          "src/a*.ts:3: 3 lines exceed limit 2\nsrc/aX.ts:3: 3 lines exceed limit 2\nsrc/ab.ts:3: 3 lines exceed limit 2\n",
      });
      expectStdout({
        cwd: root,
        args: ["2", "--include", "./src/{a,b}.ts"],
        status: 1,
        stdout: "src/{a,b}.ts:3: 3 lines exceed limit 2\n",
      });
      expectStdout({
        cwd: root,
        args: ["2", "--include", "src/a\\*.ts"],
        status: 1,
        stdout: "src/a*.ts:3: 3 lines exceed limit 2\n",
      });
    },
  );
});
