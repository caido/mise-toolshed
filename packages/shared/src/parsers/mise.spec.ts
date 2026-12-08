import assert from "node:assert/strict";
import { test } from "vitest";
import { parseMise } from "./mise.ts";

test("parseMise reads a tool pin and UV_LOCKED", () => {
  const text = '[tools]\nnode = "24.22.0"\n\n[env]\nUV_LOCKED = "1"\n';
  assert.deepEqual(parseMise(".mise/config.toml", text), {
    sites: [
      {
        kind: "tool",
        name: "node",
        value: { shape: "string", text: "24.22.0" },
        path: ".mise/config.toml",
        line: 2,
      },
    ],
    miseUvLocked: true,
    npmrcFrozen: false,
  });
});

test("parseMise reports an unreadable file when the TOML is invalid", () => {
  assert.deepEqual(parseMise("mise.toml", "[tools"), {
    sites: [{ kind: "unreadable", format: "mise", path: "mise.toml", line: 1 }],
    miseUvLocked: false,
    npmrcFrozen: false,
  });
});
