import assert from "node:assert/strict";
import { test } from "vitest";
import { parseNpmrc } from "./npmrc.ts";

test("parseNpmrc reads a quoted true as frozen", () => {
  assert.equal(parseNpmrc('frozen-lockfile = "true"\n'), true);
});

test("parseNpmrc is false when the last value is false", () => {
  assert.equal(parseNpmrc("# frozen-lockfile=true\nfrozen-lockfile=false\n"), false);
});

test("parseNpmrc is false when the key is absent", () => {
  assert.equal(parseNpmrc("registry=https://registry.npmjs.org\n"), false);
});
