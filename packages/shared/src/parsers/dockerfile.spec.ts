import assert from "node:assert/strict";
import { test } from "vitest";
import { parseDockerfile } from "./dockerfile.ts";

test("parseDockerfile reads a stage image and pnpm install commands", () => {
  const text =
    'FROM node:24 AS base\nRUN pnpm install\nRUN ["pnpm", "install", "--frozen-lockfile"]\n';
  assert.deepEqual(parseDockerfile("Dockerfile", text), {
    sites: [
      {
        kind: "image",
        origin: "dockerfile",
        reference: "node:24",
        priorStageNames: [],
        path: "Dockerfile",
        line: 1,
      },
      {
        kind: "install-command",
        tool: "pnpm",
        command: "pnpm install",
        scopedEnv: [],
        scriptLocked: false,
        commandLock: undefined,
        honorMiseEnv: false,
        path: "Dockerfile",
        line: 2,
      },
      {
        kind: "install-command",
        tool: "pnpm",
        command: "pnpm install --frozen-lockfile",
        scopedEnv: [],
        scriptLocked: false,
        commandLock: undefined,
        honorMiseEnv: false,
        path: "Dockerfile",
        line: 3,
      },
    ],
    miseUvLocked: false,
    npmrcFrozen: false,
  });
});
