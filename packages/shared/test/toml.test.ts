import assert from "node:assert/strict";
import { test } from "vitest";
import { getTomlKeyLine, isTomlTable, parseToml } from "../src/parsers/toml.ts";

test("parseToml reads a string, a nested table, and a boolean", () => {
  const document = parseToml('[tool.uv]\nexclude-newer = "7 days"\ndry-run = false\n');
  assert.equal(isTomlTable(document), true);
  assert.equal(isTomlTable(document) && isTomlTable(document.tool), true);
  const tool = isTomlTable(document) ? document.tool : undefined;
  const uv = isTomlTable(tool) ? tool.uv : undefined;
  assert.equal(isTomlTable(uv), true);
  assert.equal(isTomlTable(uv) && uv["exclude-newer"], "7 days");
  assert.equal(isTomlTable(uv) && uv["dry-run"], false);
});

test("isTomlTable rejects a list, a date, and a scalar", () => {
  const dated = parseToml("when = 2024-01-01\n");
  const listed = parseToml("items = [1, 2]\n");
  assert.equal(isTomlTable(dated), true);
  assert.equal(isTomlTable(dated) && isTomlTable(dated.when), false);
  assert.equal(isTomlTable(listed) && isTomlTable(listed.items), false);
  assert.equal(isTomlTable(null), false);
  assert.equal(isTomlTable("node"), false);
  assert.equal(isTomlTable(1), false);
});

test("parseToml throws when the TOML is invalid", () => {
  assert.throws(() => parseToml("[settings\n"));
});

test("getTomlKeyLine uses the key inside the named table", () => {
  const text = 'exclude-newer = "1 day"\n\n[tool.uv]\nexclude-newer = "7 days"\n';
  assert.equal(getTomlKeyLine(text, "exclude-newer", "[tool.uv]"), 4);
});

test("getTomlKeyLine accepts a quoted key and indentation", () => {
  const text = '[tool.uv]\n  "exclude-newer" = "1 day"\n';
  assert.equal(getTomlKeyLine(text, "exclude-newer", "[tool.uv]"), 2);
});

test("getTomlKeyLine reports the first of a repeated key", () => {
  const text = '[tool.uv]\nexclude-newer = "1 day"\nexclude-newer = "7 days"\n';
  assert.equal(getTomlKeyLine(text, "exclude-newer", "[tool.uv]"), 2);
});

test("getTomlKeyLine reports the table header when the key is not on its own line", () => {
  const text = '[tool.uv]\npip = { exclude-newer = "1 day" }\n';
  assert.equal(getTomlKeyLine(text, "exclude-newer", "[tool.uv]"), 1);
});

test("getTomlKeyLine reports line 1 when the key and the header are both missing", () => {
  const text = 'tool.uv.exclude-newer = "1 day"\n';
  assert.equal(getTomlKeyLine(text, "exclude-newer", "[tool.uv]"), 1);
});

test("getTomlKeyLine does not treat a longer key as the same key", () => {
  const text = "[tool.uv]\nexclude-newer-package = { tqdm = false }\n";
  assert.equal(getTomlKeyLine(text, "exclude-newer", "[tool.uv]"), 1);
});
