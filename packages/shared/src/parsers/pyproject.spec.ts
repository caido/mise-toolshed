import assert from "node:assert/strict";
import { test } from "vitest";
import { parsePyproject } from "./pyproject.ts";

test("parsePyproject reads a project dependency and its package name", () => {
  const text = '[project]\ndependencies = ["requests==2.32.3"]\n';
  assert.deepEqual(parsePyproject("pyproject.toml", text), {
    sites: [
      {
        kind: "dependency",
        family: "python",
        name: "requests",
        spec: "requests==2.32.3",
        path: "pyproject.toml",
        line: 2,
      },
    ],
    miseUvLocked: false,
    npmrcFrozen: false,
  });
});

test("parsePyproject reports an unreadable file when the TOML is invalid", () => {
  assert.deepEqual(parsePyproject("pyproject.toml", "[project"), {
    sites: [{ kind: "unreadable", format: "pyproject", path: "pyproject.toml", line: 1 }],
    miseUvLocked: false,
    npmrcFrozen: false,
  });
});
