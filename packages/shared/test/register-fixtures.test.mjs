import assert from "node:assert/strict";
import { test } from "vitest";
import { z } from "zod";
import { fixtureTestOptions, registerFixtures } from "../test-support/register-fixtures.mjs";

const mode = { mode: { "mise.toml": 0 } };
const protoFiles = JSON.parse('{"__proto__":"kept\\n"}');
const protoMode = JSON.parse('{"__proto__":0}');

test("a mode case stays active when reads can be denied", () => {
  assert.deepEqual(fixtureTestOptions({ pending: undefined, ...mode }, true), {});
});

test("a mode case is skipped when reads cannot be denied", () => {
  assert.deepEqual(fixtureTestOptions(mode, false), {
    skip: "cannot deny file reads for this user or platform",
  });
});

test("a pending case stays a todo when it has no mode", () => {
  assert.deepEqual(fixtureTestOptions({ pending: "NON-139" }, false), { todo: true });
});

test("a fixture file named __proto__ rejects a non-string body", () => {
  assert.throws(
    () =>
      registerFixtures(
        ["-e", ""],
        [
          {
            name: "bad proto body",
            files: JSON.parse('{"__proto__":1}'),
            status: 0,
            stderr: "",
          },
        ],
      ),
    (error) => error instanceof z.ZodError,
  );
});

test("a fixture file named __proto__ rejects a mode other than 0", () => {
  assert.throws(
    () =>
      registerFixtures(
        ["-e", ""],
        [
          {
            name: "bad proto mode",
            files: protoFiles,
            mode: JSON.parse('{"__proto__":7}'),
            status: 0,
            stderr: "",
          },
        ],
      ),
    (error) => error instanceof z.ZodError,
  );
});

test("a pending mode case keeps its todo and records the skip", () => {
  assert.deepEqual(fixtureTestOptions({ pending: "NON-139", ...mode }, false), {
    todo: true,
    skip: "cannot deny file reads for this user or platform",
  });
});

registerFixtures(
  ["-e", "process.stdout.write(require('node:fs').readFileSync('__proto__','utf8'))"],
  [
    {
      name: "a fixture file named __proto__ is written",
      files: protoFiles,
      status: 0,
      stderr: "",
      stdout: "kept\n",
    },
  ],
);

registerFixtures(
  [
    "-e",
    "const mode = require('node:fs').statSync('__proto__').mode & 0o777; process.stdout.write(mode === 0 ? 'denied\\n' : 'open\\n')",
  ],
  [
    {
      name: "a fixture file named __proto__ keeps mode 0",
      files: protoFiles,
      mode: protoMode,
      status: 0,
      stderr: "",
      stdout: "denied\n",
    },
  ],
);
