import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "../../shared/test-support/register-fixtures.mjs";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(packageRoot, "../..");
const bundle = path.join(packageRoot, "dist", "check-max-lines.mjs");
const oneLine = "a\n";
const clean = { status: 0, stdout: "", stderr: "" };

function buildLines(count) {
  return `${"line\n".repeat(count)}`;
}

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

function scan(cwd, limit, env = process.env) {
  return spawnSync(process.execPath, [bundle, String(limit)], { cwd, encoding: "utf8", env });
}

async function setupTree(root, files) {
  for (const [relativePath, text] of Object.entries(files)) {
    const full = path.join(root, relativePath);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, text);
  }
}

async function withRepo(files, body) {
  const root = await mkdtemp(path.join(tmpdir(), "check-max-lines-"));
  try {
    git(root, ["init", "-b", "main"]);
    await setupTree(root, files.tracked);
    const tracked = Object.keys(files.tracked);
    if (tracked.length > 0) git(root, ["add", "--", ...tracked]);
    await setupTree(root, files.untracked ?? {});
    await body(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function expectResult({ result, expected }) {
  assert.equal(result.status, expected.status, result.stdout + result.stderr);
  assert.equal(result.stdout, expected.stdout);
  assert.equal(result.stderr, expected.stderr);
}

test("comments and blank lines count, and the limit includes the last line", async () => {
  const tracked = { "src/app.ts": "// comment\n\ncode\n" };
  await withRepo({ tracked }, async (root) => {
    expectResult({ result: scan(root, 3), expected: clean });
    expectResult({
      result: scan(root, 2),
      expected: {
        status: 1,
        stdout: "src/app.ts:3: 3 lines exceed limit 2\n",
        stderr: "",
      },
    });
  });
});

test("a last line without a newline counts", async () => {
  await withRepo({ tracked: { "src/app.ts": "one\ntwo" } }, async (root) => {
    expectResult({ result: scan(root, 2), expected: clean });
    expectResult({
      result: scan(root, 1),
      expected: {
        status: 1,
        stdout: "src/app.ts:2: 2 lines exceed limit 1\n",
        stderr: "",
      },
    });
  });
});

test("CRLF is one line break", async () => {
  await withRepo({ tracked: { "src/app.ts": "one\r\ntwo\r\n" } }, async (root) => {
    expectResult({ result: scan(root, 2), expected: clean });
  });
});

test("an empty file has no lines", async () => {
  await withRepo({ tracked: { "src/empty.ts": "" } }, async (root) => {
    expectResult({ result: scan(root, 1), expected: clean });
  });
});

test("findings are sorted by path", async () => {
  await withRepo(
    { tracked: { "b.ts": buildLines(2), "a.ts": buildLines(4), "nested/c.ts": buildLines(2) } },
    async (root) => {
      expectResult({
        result: scan(root, 1),
        expected: {
          status: 1,
          stdout:
            "a.ts:2: 4 lines exceed limit 1\nb.ts:2: 2 lines exceed limit 1\nnested/c.ts:2: 2 lines exceed limit 1\n",
          stderr: "",
        },
      });
    },
  );
});

test("an untracked file is not counted", async () => {
  await withRepo(
    { tracked: { "src/ok.ts": oneLine }, untracked: { "src/big.ts": buildLines(20) } },
    async (root) => {
      expectResult({ result: scan(root, 1), expected: clean });
    },
  );
});

test("a tracked path with a space counts", async () => {
  await withRepo({ tracked: { "my file.ts": buildLines(2) } }, async (root) => {
    expectResult({
      result: scan(root, 1),
      expected: {
        status: 1,
        stdout: "my file.ts:2: 2 lines exceed limit 1\n",
        stderr: "",
      },
    });
  });
});

test("a missing tracked file is unreadable", async () => {
  await withRepo({ tracked: { "src/gone.ts": oneLine } }, async (root) => {
    await rm(path.join(root, "src/gone.ts"));
    expectResult({
      result: scan(root, 10),
      expected: {
        status: 1,
        stdout: "src/gone.ts:1: tracked path is unreadable\n",
        stderr: "",
      },
    });
  });
});

test("a directory that is not a git repository exits 1", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "check-max-lines-plain-"));
  try {
    await writeFile(path.join(root, "app.ts"), buildLines(5));
    expectResult({
      result: scan(root, 1),
      expected: {
        status: 1,
        stdout: "",
        stderr: "check-max-lines: not a git repository\n",
      },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a scan fails when git is not on PATH", async () => {
  const emptyPath = await mkdtemp(path.join(tmpdir(), "check-max-lines-nopath-"));
  try {
    await withRepo({ tracked: { "src/ok.ts": oneLine } }, async (root) => {
      expectResult({
        result: scan(root, 1, { ...process.env, PATH: emptyPath }),
        expected: {
          status: 1,
          stdout: "",
          stderr: "check-max-lines: git ls-files failed\n",
        },
      });
    });
  } finally {
    await rm(emptyPath, { recursive: true, force: true });
  }
});

test("markdown, fixtures, and source names that are not skips count", async () => {
  const tracked = {
    "README.md": buildLines(3),
    "test/cases.json": buildLines(3),
    "src/generated.ts": buildLines(3),
    "src/lock.ts": buildLines(3),
    "src/clock.ts": buildLines(3),
    "src/foo_lock.json": buildLines(3),
    "Generated/api.ts": buildLines(3),
  };
  await withRepo({ tracked }, async (root) => {
    expectResult({
      result: scan(root, 2),
      expected: {
        status: 1,
        stdout:
          "Generated/api.ts:3: 3 lines exceed limit 2\n" +
          "README.md:3: 3 lines exceed limit 2\n" +
          "src/clock.ts:3: 3 lines exceed limit 2\n" +
          "src/foo_lock.json:3: 3 lines exceed limit 2\n" +
          "src/generated.ts:3: 3 lines exceed limit 2\n" +
          "src/lock.ts:3: 3 lines exceed limit 2\n" +
          "test/cases.json:3: 3 lines exceed limit 2\n",
        stderr: "",
      },
    });
  });
});

test("a binary asset with line breaks is still a finding", async () => {
  await withRepo({ tracked: { "assets/logo.bin": "\0\0\n\n\n" } }, async (root) => {
    expectResult({
      result: scan(root, 2),
      expected: {
        status: 1,
        stdout: "assets/logo.bin:3: 3 lines exceed limit 2\n",
        stderr: "",
      },
    });
  });
});

test("a compound test or spec extension is skipped, and test/cases.json counts", async () => {
  await withRepo(
    {
      tracked: {
        "src/ok.ts": oneLine,
        "src/foo.test.d.ts": buildLines(30),
        "src/foo.spec.d.ts": buildLines(30),
        "test/cases.json": buildLines(3),
      },
    },
    async (root) => {
      expectResult({
        result: scan(root, 2),
        expected: {
          status: 1,
          stdout: "test/cases.json:3: 3 lines exceed limit 2\n",
          stderr: "",
        },
      });
    },
  );
});

test("lockfiles, generated files, test files, and snapshots are skipped", async () => {
  const tracked = {
    "src/ok.ts": oneLine,
    "pnpm-lock.yaml": buildLines(30),
    "packages/app/Cargo.lock": buildLines(30),
    "skills-lock.json": buildLines(30),
    "go.sum": buildLines(30),
    "generated/api.ts": buildLines(30),
    "src/api.generated.ts": buildLines(30),
    "dist/bundle.js": buildLines(30),
    "src/app.test.ts": buildLines(30),
    "src/app.spec.ts": buildLines(30),
    "src/Foo.TEST.ts": buildLines(30),
    "src/File.SNAP": buildLines(30),
    "__snapshots__/app.snap": buildLines(30),
    "comp.spec.ts-snapshots/bar.png": buildLines(30),
  };
  await withRepo({ tracked }, async (root) => {
    expectResult({ result: scan(root, 1), expected: clean });
  });
});

test("a symlink counts its link text", async () => {
  await withRepo({ tracked: { "src/app.ts": buildLines(3) } }, async (root) => {
    await symlink("src/app.ts", path.join(root, "alias.ts"));
    git(root, ["add", "--", "alias.ts"]);
    expectResult({
      result: scan(root, 2),
      expected: {
        status: 1,
        stdout: "src/app.ts:3: 3 lines exceed limit 2\n",
        stderr: "",
      },
    });
  });
});

test("a symlink to a directory counts the link text", async () => {
  await withRepo({ tracked: { "src/ok.ts": oneLine } }, async (root) => {
    await symlink("src", path.join(root, "linked"));
    git(root, ["add", "--", "linked"]);
    expectResult({ result: scan(root, 1), expected: clean });
  });
});

test("the checkout lists tracked files at limit 100000", () => {
  expectResult({ result: scan(repoRoot, 100000), expected: clean });
});

test("the Validate workflow runs check-max-lines with limit 250", () => {
  const workflow = readFileSync(path.join(repoRoot, ".github/workflows/validate.yml"), "utf8");
  assert.match(workflow, /node packages\/check-max-lines\/dist\/check-max-lines\.mjs 250\n/);
});
