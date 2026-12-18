import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { mise, must, withPlugin } from "./plugin/support.mjs";
import { startMirror } from "./support/release-mirror.mjs";

// GitHub lists newest first. The plugin orders by published_at, oldest first.
const releases = [
  {
    tag_name: "release-only-v1-v2",
    draft: false,
    prerelease: false,
    published_at: "2026-12-04T00:00:00Z",
  },
  {
    tag_name: "release-only-v1.0.0+build-v2",
    draft: false,
    prerelease: false,
    published_at: "2026-11-03T00:00:00Z",
  },
  {
    tag_name: "prerelease-only-v1.0.0",
    draft: false,
    prerelease: true,
    published_at: "2026-12-03T00:00:00Z",
  },
  {
    tag_name: "draft-only-v1.0.0",
    draft: true,
    prerelease: false,
    published_at: "2026-12-02T00:00:00Z",
  },
  {
    tag_name: "release-only-v1.0.0",
    draft: false,
    prerelease: false,
    published_at: "2026-11-01T00:00:00Z",
  },
  {
    tag_name: "check-exact-versions-v1.0.0",
    draft: false,
    prerelease: false,
    published_at: "2026-10-01T00:00:00Z",
  },
];

const names = ["check-exact-versions", "release-only"];

test("mise search lists tools that have a published release", async () => {
  const work = await mkdtemp(path.join(tmpdir(), "toolshed-catalog-"));
  await writeFile(path.join(work, "releases.json"), `${JSON.stringify(releases)}\n`);
  const mirror = await startMirror(work);
  try {
    await withPlugin(({ env, project }) => {
      env.TOOLSHED_RELEASES_URL = `${mirror.url}/releases.json`;
      const listed = must(
        mise(env, project, ["search", "toolshed:", "--match-type", "contains", "--no-header"]),
        "search",
      );
      const found = names.map((name) => listed.indexOf(`toolshed:${name}`));
      assert.ok(
        found.every((index) => index >= 0),
        listed,
      );
      for (let index = 1; index < found.length; index += 1) {
        assert.ok((found[index - 1] ?? -1) < (found[index] ?? -1), listed);
      }
      assert.equal(listed.includes("toolshed:draft-only"), false, listed);
      assert.equal(listed.includes("toolshed:prerelease-only"), false, listed);
      assert.equal(listed.includes("toolshed:release-only-v1"), false, listed);
    });
  } finally {
    await mirror.close();
    await rm(work, { recursive: true, force: true });
  }
});

test("mise search orders tools by published_at, not by document order", async () => {
  const work = await mkdtemp(path.join(tmpdir(), "toolshed-order-"));
  const releases = [
    {
      tag_name: "zeta-v1.0.0",
      draft: false,
      prerelease: false,
      published_at: "2020-01-01T00:00:00Z",
    },
    {
      tag_name: "alpha-tie-v1.0.0",
      draft: false,
      prerelease: false,
      published_at: "2022-01-01T00:00:00Z",
    },
    {
      tag_name: "zeta-tie-v1.0.0",
      draft: false,
      prerelease: false,
      published_at: "2022-01-01T00:00:00Z",
    },
    {
      tag_name: "middle-v1.0.0",
      draft: false,
      prerelease: false,
      published_at: "2024-01-01T00:00:00Z",
    },
    {
      tag_name: "middle-v1.1.0",
      draft: false,
      prerelease: false,
      published_at: "2024-06-01T00:00:00Z",
    },
    {
      tag_name: "alpha-v1.0.0",
      draft: false,
      prerelease: false,
      published_at: "2021-01-01T00:00:00Z",
    },
    {
      tag_name: "undated-v1.0.0",
      draft: false,
      prerelease: false,
    },
  ];
  await writeFile(path.join(work, "releases.json"), `${JSON.stringify(releases)}\n`);
  const mirror = await startMirror(work);
  try {
    await withPlugin(({ env, project }) => {
      env.TOOLSHED_RELEASES_URL = `${mirror.url}/releases.json`;
      const listed = must(
        mise(env, project, ["search", "toolshed:", "--match-type", "contains", "--no-header"]),
        "search",
      );
      const names = ["zeta", "alpha", "alpha-tie", "zeta-tie", "middle", "undated"];
      const found = names.map((name) => listed.indexOf(`toolshed:${name}`));
      assert.ok(
        found.every((index) => index >= 0),
        listed,
      );
      for (let index = 1; index < found.length; index += 1) {
        assert.ok((found[index - 1] ?? -1) < (found[index] ?? -1), listed);
      }
      const versions = must(mise(env, project, ["ls-remote", "toolshed:middle"]), "ls-remote");
      assert.equal(versions, "1.0.0\n1.1.0\n");
    });
  } finally {
    await mirror.close();
    await rm(work, { recursive: true, force: true });
  }
});
