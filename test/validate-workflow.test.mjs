import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(
  new URL("../.github/workflows/validate.yml", import.meta.url),
  "utf8",
);

test("the Validate workflow does not run check-max-lines", () => {
  assert.equal(workflow.includes("check-max-lines"), false);
});
