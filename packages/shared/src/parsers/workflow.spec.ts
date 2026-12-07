import assert from "node:assert/strict";
import { test } from "vitest";
import { parseWorkflow } from "./workflow.ts";

test("parseWorkflow reads an action and a pnpm install run", () => {
  const text =
    "jobs:\n  test:\n    steps:\n      - uses: actions/checkout@v4\n      - run: pnpm install\n";
  assert.deepEqual(parseWorkflow(".github/workflows/ci.yml", text), {
    sites: [
      {
        kind: "action",
        uses: "actions/checkout@v4",
        comment: "",
        path: ".github/workflows/ci.yml",
        line: 4,
      },
      {
        kind: "install-command",
        tool: "pnpm",
        command: "pnpm install",
        scopedEnv: [],
        scriptLocked: false,
        commandLock: undefined,
        honorMiseEnv: false,
        path: ".github/workflows/ci.yml",
        line: 5,
      },
    ],
    miseUvLocked: false,
    npmrcFrozen: false,
  });
});
