import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = path.join(packageRoot, "dist", "check-max-lines.mjs");

function git(cwd: string, args: readonly string[]): void {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

async function withRepo(
  files: Readonly<Record<string, string | Uint8Array>>,
  body: (root: string) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(path.join(tmpdir(), "check-max-lines-rust-"));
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

test("an inline cfg(test) module is left out of a .rs count", async () => {
  const source = `fn a() {}
fn b() {}
#[cfg(test)]
mod tests {
    fn works() {}
}
`;
  await withRepo({ "src/lib.rs": source }, async (root) => {
    expectStdout({ cwd: root, args: ["2"], status: 0, stdout: "" });
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/lib.rs:2: 2 lines exceed limit 1\n",
    });
  });
});

test("cfg all with test is left out, and cfg any with test is counted", async () => {
  const skipped = `fn a() {}
#[cfg(all(test, unix))]
mod tests {
    fn works() {}
}
`;
  const counted = `fn a() {}
#[cfg(any(test, unix))]
mod maybe {
    fn works() {}
}
`;
  await withRepo({ "src/skip.rs": skipped, "src/count.rs": counted }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/count.rs:2: 5 lines exceed limit 1\n",
    });
  });
});

test("cfg not test and a module without cfg stay in the count", async () => {
  const notTest = `fn a() {}
#[cfg(not(test))]
mod prod {
    fn works() {}
}
`;
  const plain = `fn a() {}
mod helpers {
    fn works() {}
}
`;
  await withRepo({ "src/not.rs": notTest, "src/plain.rs": plain }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/not.rs:2: 5 lines exceed limit 1\nsrc/plain.rs:2: 4 lines exceed limit 1\n",
    });
  });
});

test("cfg(test) on a function and an external test module stay in the count", async () => {
  const functionCfg = `fn a() {}
#[cfg(test)]
fn helper() {}
`;
  const external = `fn a() {}
#[cfg(test)]
mod tests;
`;
  await withRepo({ "src/func.rs": functionCfg, "src/ext.rs": external }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/ext.rs:2: 3 lines exceed limit 1\nsrc/func.rs:2: 3 lines exceed limit 1\n",
    });
  });
});

test("an inner cfg(test) module and a nested cfg(test) module are left out", async () => {
  const inner = `fn a() {}
fn b() {}
mod tests {
    #![cfg(test)]
    fn works() {}
}
`;
  const nested = `fn a() {}
fn b() {}
mod outer {
    #[cfg(test)]
    mod tests {
        fn works() {}
    }
}
`;
  await withRepo({ "src/inner.rs": inner, "src/nested.rs": nested }, async (root) => {
    expectStdout({ cwd: root, args: ["4"], status: 0, stdout: "" });
    expectStdout({
      cwd: root,
      args: ["3"],
      status: 1,
      stdout: "src/nested.rs:8: 4 lines exceed limit 3\n",
    });
  });
});

test("production lines after a skipped module keep their file line numbers", async () => {
  const source = `#[cfg(test)]
mod tests {
    fn works() {}
}
fn a() {}
fn b() {}
`;
  await withRepo({ "src/lib.rs": source }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/lib.rs:6: 2 lines exceed limit 1\n",
    });
  });
});

test("an unparsed .rs file counts every line", async () => {
  await withRepo({ "src/broken.rs": "fn (\nline\nline\n" }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["2"],
      status: 1,
      stdout: "src/broken.rs:3: 3 lines exceed limit 2\n",
    });
  });
});

test("invalid UTF-8 in a .rs file counts every line", async () => {
  const bytes = Uint8Array.from([0xff, 0x0a, 0x61, 0x0a, 0x62, 0x0a]);
  await withRepo({ "src/bad.rs": bytes }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["2"],
      status: 1,
      stdout: "src/bad.rs:3: 3 lines exceed limit 2\n",
    });
  });
});

test("the same cfg(test) text in a .ts file counts every line", async () => {
  const source = `fn a() {}
#[cfg(test)]
mod tests {
    fn works() {}
}
`;
  await withRepo({ "src/lib.ts": source }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["2"],
      status: 1,
      stdout: "src/lib.ts:3: 5 lines exceed limit 2\n",
    });
  });
});

test("a lone copy of the bundle leaves inline cfg(test) modules out", async () => {
  const source = `fn a() {}
fn b() {}
#[cfg(test)]
mod tests {
    fn works() {}
}
`;
  await withRepo({ "src/lib.rs": source }, async (root) => {
    const copyDir = await mkdtemp(path.join(tmpdir(), "check-max-lines-bundle-"));
    try {
      const copy = path.join(copyDir, "check-max-lines.mjs");
      await cp(bundle, copy);
      assert.deepEqual(await readdir(copyDir), ["check-max-lines.mjs"]);
      const result = spawnSync(process.execPath, [copy, "2"], { cwd: root, encoding: "utf8" });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(result.stdout, "");
      assert.equal(result.stderr, "");
    } finally {
      await rm(copyDir, { recursive: true, force: true });
    }
  });
});

test("a non-ASCII production line still leaves the following cfg(test) module out", async () => {
  const source = `fn a() { let s = "é"; }
fn b() {}
#[cfg(test)]
mod tests {
    fn works() {}
}
`;
  await withRepo({ "src/lib.rs": source }, async (root) => {
    expectStdout({ cwd: root, args: ["2"], status: 0, stdout: "" });
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/lib.rs:2: 2 lines exceed limit 1\n",
    });
  });
});

test("an inline cfg(test) module inside a function is left out", async () => {
  const source = `fn a() {
    #[cfg(test)]
    mod tests {
        fn works() {}
    }
}
`;
  await withRepo({ "src/lib.rs": source }, async (root) => {
    expectStdout({ cwd: root, args: ["2"], status: 0, stdout: "" });
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/lib.rs:6: 2 lines exceed limit 1\n",
    });
  });
});

test("a cfg(test) module on the same line as its attribute is left out", async () => {
  const source = `fn a() {}
#[cfg(test)] mod tests { fn works() {} }
fn b() {}
`;
  await withRepo({ "src/lib.rs": source }, async (root) => {
    expectStdout({ cwd: root, args: ["2"], status: 0, stdout: "" });
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/lib.rs:3: 2 lines exceed limit 1\n",
    });
  });
});

test("a UTF-8 BOM still leaves the following cfg(test) module out", async () => {
  const source = `\uFEFFfn a() {}
fn b() {}
#[cfg(test)]
mod tests {
    fn works() {}
}
`;
  await withRepo({ "src/lib.rs": source }, async (root) => {
    expectStdout({ cwd: root, args: ["2"], status: 0, stdout: "" });
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/lib.rs:2: 2 lines exceed limit 1\n",
    });
  });
});

test("cfg test equals a value and empty any stay in the count", async () => {
  const equals = `fn a() {}
#[cfg(test = "x")]
mod maybe {
    fn works() {}
}
`;
  const emptyAny = `fn a() {}
#[cfg(any())]
mod never {
    fn works() {}
}
`;
  await withRepo({ "src/eq.rs": equals, "src/any.rs": emptyAny }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["1"],
      status: 1,
      stdout: "src/any.rs:2: 5 lines exceed limit 1\nsrc/eq.rs:2: 5 lines exceed limit 1\n",
    });
  });
});

test("an include glob still leaves inline cfg(test) modules out of a .rs count", async () => {
  const source = `fn a() {}
fn b() {}
#[cfg(test)]
mod tests {
    fn works() {}
}
`;
  await withRepo({ "src/lib.rs": source }, async (root) => {
    expectStdout({
      cwd: root,
      args: ["2", "--include", "*.rs"],
      status: 0,
      stdout: "",
    });
  });
});
