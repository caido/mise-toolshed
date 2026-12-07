import assert from "node:assert/strict";
import { test } from "vitest";
import { parseYamlKey, unquoteYaml, yamlScalar } from "./yaml.ts";

test("parseYamlKey reads the indent, the key, and the value", () => {
  assert.deepEqual(parseYamlKey("  image: node:24"), {
    indent: 2,
    key: "image",
    value: "node:24",
  });
});

test("parseYamlKey returns undefined when the line is not a key", () => {
  assert.equal(parseYamlKey("- not a key"), undefined);
});

test("yamlScalar splits a trailing comment from the value", () => {
  assert.deepEqual(yamlScalar("node:24 # pin"), { value: "node:24", comment: "pin" });
});

test("unquoteYaml reads a double-quoted scalar and a doubled single quote", () => {
  assert.equal(unquoteYaml('"true"'), "true");
  assert.equal(unquoteYaml("'a''b'"), "a'b");
});
