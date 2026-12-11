import assert from "node:assert/strict";
import { test } from "vitest";
import { parsePackageJson } from "../src/parsers/package-json.ts";
import { parseRecord } from "../src/parsers/parse-unknown.ts";

test("parseRecord keeps an own __proto__ key and rejects an array and null", () => {
  const value: unknown = JSON.parse('{"__proto__":"^1.0.0","left-pad":"1.0.0"}');
  const record = parseRecord(value);
  assert.ok(record);
  assert.equal(record, value);
  assert.equal(Object.getOwnPropertyDescriptor(record, "__proto__")?.value, "^1.0.0");
  assert.equal(record["left-pad"], "1.0.0");
  assert.equal(parseRecord(null), undefined);
  assert.equal(parseRecord([]), undefined);
  assert.equal(parseRecord("left-pad"), undefined);
});

test("parsePackageJson reports a dependency named __proto__", () => {
  const text = '{\n  "dependencies": {\n    "__proto__": "^1.0.0"\n  }\n}\n';
  const parsed = parsePackageJson("package.json", text);
  assert.deepEqual(parsed, {
    sites: [
      {
        kind: "dependency",
        family: "npm",
        name: "__proto__",
        spec: "^1.0.0",
        path: "package.json",
        line: 3,
      },
    ],
    miseUvLocked: false,
    npmrcFrozen: false,
  });
});
