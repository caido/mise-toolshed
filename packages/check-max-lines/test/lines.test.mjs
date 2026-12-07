import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "../../shared/test-support/register-fixtures.mjs";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(packageRoot, "../..");
const bundle = path.join(packageRoot, "dist", "check-max-lines.mjs");
const counted = "a\n";

function textLines(count) {
  return `${"line\n".repeat(count)}`;
}

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

function scan(cwd, limit, env = process.env) {
  return spawnSync(process.execPath, [bundle, String(limit)], { cwd, encoding: "utf8", env });
}

async function writeTree(root, files) {
  for (const [relativePath, text] of Object.entries(files)) {
    const full = path.join(root, relativePath);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, text);
  }
}

async function withRepo(files, run) {
  const root = await mkdtemp(path.join(tmpdir(), "check-max-lines-"));
  try {
    git(root, ["init", "-b", "main"]);
    await writeTree(root, files.tracked);
    const tracked = Object.keys(files.tracked);
    if (tracked.length > 0) git(root, ["add", "--", ...tracked]);
    await writeTree(root, files.untracked ?? {});
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function expectResult(result, expected) {
  assert.equal(result.status, expected.status, result.stdout + result.stderr);
  assert.equal(result.stdout, expected.stdout);
  assert.equal(result.stderr, expected.stderr);
}

test("comments and blank lines count, and the limit includes the last line", async () => {
  const tracked = { "src/app.ts": "// comment\n\ncode\n" };
  await withRepo({ tracked }, async (root) => {
    expectResult(scan(root, 3), { status: 0, stdout: "", stderr: "" });
    expectResult(scan(root, 2), {
      status: 1,
      stdout: "src/app.ts:3: 3 lines exceed limit 2\n",
      stderr: "",
    });
  });
});

test("a last line without a newline counts", async () => {
  await withRepo({ tracked: { "src/app.ts": "one\ntwo" } }, async (root) => {
    expectResult(scan(root, 2), { status: 0, stdout: "", stderr: "" });
    expectResult(scan(root, 1), {
      status: 1,
      stdout: "src/app.ts:2: 2 lines exceed limit 1\n",
      stderr: "",
    });
  });
});

test("CRLF is one line break", async () => {
  await withRepo({ tracked: { "src/app.ts": "one\r\ntwo\r\n" } }, async (root) => {
    expectResult(scan(root, 2), { status: 0, stdout: "", stderr: "" });
  });
});

test("an empty file has no lines", async () => {
  await withRepo({ tracked: { "src/empty.ts": "" } }, async (root) => {
    expectResult(scan(root, 1), { status: 0, stdout: "", stderr: "" });
  });
});

test("findings are sorted by path", async () => {
  await withRepo(
    { tracked: { "b.ts": textLines(2), "a.ts": textLines(4), "nested/c.ts": textLines(2) } },
    async (root) => {
      expectResult(scan(root, 1), {
        status: 1,
        stdout:
          "a.ts:2: 4 lines exceed limit 1\nb.ts:2: 2 lines exceed limit 1\nnested/c.ts:2: 2 lines exceed limit 1\n",
        stderr: "",
      });
    },
  );
});

test("an untracked file is not counted", async () => {
  await withRepo(
    { tracked: { "src/ok.ts": counted }, untracked: { "src/big.ts": textLines(20) } },
    async (root) => {
      expectResult(scan(root, 1), { status: 0, stdout: "", stderr: "" });
    },
  );
});

test("a tracked path with a space counts", async () => {
  await withRepo({ tracked: { "my file.ts": textLines(2) } }, async (root) => {
    expectResult(scan(root, 1), {
      status: 1,
      stdout: "my file.ts:2: 2 lines exceed limit 1\n",
      stderr: "",
    });
  });
});

test("a missing tracked file is unreadable", async () => {
  await withRepo({ tracked: { "src/gone.ts": counted } }, async (root) => {
    await rm(path.join(root, "src/gone.ts"));
    expectResult(scan(root, 10), {
      status: 1,
      stdout: "src/gone.ts:1: tracked path is unreadable\n",
      stderr: "",
    });
  });
});

test("a directory that is not a git repository exits 1", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "check-max-lines-plain-"));
  try {
    await writeFile(path.join(root, "app.ts"), textLines(5));
    expectResult(scan(root, 1), {
      status: 1,
      stdout: "",
      stderr: "check-max-lines: not a git repository\n",
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a scan fails when git is not on PATH", async () => {
  await withRepo({ tracked: { "src/ok.ts": counted } }, async (root) => {
    const result = scan(root, 1, { ...process.env, PATH: path.dirname(process.execPath) });
    expectResult(result, {
      status: 1,
      stdout: "",
      stderr: "check-max-lines: git ls-files failed\n",
    });
  });
});

test("markdown, fixtures, and source names that are not skips count", async () => {
  const tracked = {
    "README.md": textLines(3),
    "test/cases.json": textLines(3),
    "src/generated.ts": textLines(3),
    "src/lock.ts": textLines(3),
    "src/clock.ts": textLines(3),
  };
  await withRepo({ tracked }, async (root) => {
    expectResult(scan(root, 2), {
      status: 1,
      stdout:
        "README.md:3: 3 lines exceed limit 2\n" +
        "src/clock.ts:3: 3 lines exceed limit 2\n" +
        "src/generated.ts:3: 3 lines exceed limit 2\n" +
        "src/lock.ts:3: 3 lines exceed limit 2\n" +
        "test/cases.json:3: 3 lines exceed limit 2\n",
      stderr: "",
    });
  });
});

test("lockfiles, generated files, test files, and snapshots are skipped", async () => {
  const tracked = {
    "src/ok.ts": counted,
    "pnpm-lock.yaml": textLines(30),
    "packages/app/Cargo.lock": textLines(30),
    "skills-lock.json": textLines(30),
    "go.sum": textLines(30),
    "generated/api.ts": textLines(30),
    "src/api.generated.ts": textLines(30),
    "dist/bundle.js": textLines(30),
    "src/app.test.ts": textLines(30),
    "src/app.spec.ts": textLines(30),
    "__snapshots__/app.snap": textLines(30),
    "comp.spec.ts-snapshots/bar.png": textLines(30),
  };
  await withRepo({ tracked }, async (root) => {
    expectResult(scan(root, 1), { status: 0, stdout: "", stderr: "" });
  });
});

test("a symlink to a directory is not counted", async () => {
  await withRepo({ tracked: { "src/ok.ts": counted } }, async (root) => {
    await symlink(path.join(root, "src"), path.join(root, "linked"));
    git(root, ["add", "--", "linked"]);
    expectResult(scan(root, 1), { status: 0, stdout: "", stderr: "" });
  });
});

test("a symlink to a file counts the target lines", async () => {
  await withRepo({ tracked: { "src/app.ts": textLines(3) } }, async (root) => {
    await symlink("src/app.ts", path.join(root, "alias.ts"));
    git(root, ["add", "--", "alias.ts"]);
    expectResult(scan(root, 1), {
      status: 1,
      stdout: "alias.ts:2: 3 lines exceed limit 1\nsrc/app.ts:2: 3 lines exceed limit 1\n",
      stderr: "",
    });
  });
});

test("the checkout lists tracked files at limit 100000", () => {
  expectResult(scan(repoRoot, 100000), { status: 0, stdout: "", stderr: "" });
});
