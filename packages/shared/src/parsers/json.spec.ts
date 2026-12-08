import assert from "node:assert/strict";
import { test } from "vitest";
import { jsonKeyLines, parseJson } from "./json.ts";

test("parseJson reads an object", () => {
  assert.deepEqual(parseJson('{"name":"left-pad"}'), { name: "left-pad" });
});

test("parseJson throws when the JSON is invalid", () => {
  assert.throws(() => parseJson("{"));
});

test("jsonKeyLines records each key line", () => {
  const text = '{\n  "dependencies": {\n    "left-pad": "1.0.0"\n  }\n}\n';
  const lines = jsonKeyLines(text);
  assert.ok(lines);
  assert.equal(lines.get("dependencies"), 2);
  assert.equal(lines.get("dependencies\0left-pad"), 3);
});

test("jsonKeyLines returns undefined when the text is not JSON", () => {
  assert.equal(jsonKeyLines("{"), undefined);
});
