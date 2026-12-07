import assert from "node:assert/strict";
import { test } from "vitest";
import { parsePackageJson } from "./package-json.ts";

test("parsePackageJson reads a dependency on its key line", () => {
  const text = '{\n  "dependencies": {\n    "left-pad": "1.0.0"\n  }\n}\n';
  assert.deepEqual(parsePackageJson("package.json", text), {
    sites: [
      {
        kind: "dependency",
        family: "npm",
        name: "left-pad",
        spec: "1.0.0",
        path: "package.json",
        line: 3,
      },
    ],
    miseUvLocked: false,
    npmrcFrozen: false,
  });
});

test("parsePackageJson reports an unreadable file when the JSON is invalid", () => {
  assert.deepEqual(parsePackageJson("package.json", "{"), {
    sites: [{ kind: "unreadable", format: "package-json", path: "package.json", line: 1 }],
    miseUvLocked: false,
    npmrcFrozen: false,
  });
});
