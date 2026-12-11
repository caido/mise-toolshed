import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { z } from "zod";

const bumpBranch =
  /^bump\/([a-z0-9]+(?:-[a-z0-9]+)*)-v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;

const pullSchema = z.object({
  head: z.object({ ref: z.string() }),
  base: z.object({ ref: z.string() }),
  merged_at: z.string().min(1).nullable().optional(),
});

const pullListSchema = z.array(pullSchema);

export type MergedReleasePlan =
  | { readonly kind: "skip" }
  | { readonly kind: "publish"; readonly tool: string; readonly version: string }
  | { readonly kind: "reject"; readonly message: string };

export function parseMergedPulls(value: unknown, defaultBranch: string): MergedReleasePlan {
  const parsed = pullListSchema.safeParse(value);
  if (!parsed.success) return { kind: "reject", message: "invalid pull list" };
  if (defaultBranch.length === 0) return { kind: "reject", message: "invalid default branch" };

  const bump: { tool: string; version: string }[] = [];
  let others = 0;
  for (const pull of parsed.data) {
    if (pull.merged_at === null || pull.merged_at === undefined) continue;
    if (pull.base.ref !== defaultBranch) continue;
    const branch = parseBumpBranch(pull.head.ref);
    if (branch === undefined) {
      others += 1;
      continue;
    }
    bump.push(branch);
  }

  if (bump.length === 0) return { kind: "skip" };
  if (bump.length > 1 || others > 0) {
    return { kind: "reject", message: "multiple pull requests for one commit" };
  }
  const only = bump[0];
  if (only === undefined)
    return { kind: "reject", message: "multiple pull requests for one commit" };
  return { kind: "publish", tool: only.tool, version: only.version };
}

function parseBumpBranch(ref: string): { tool: string; version: string } | undefined {
  const match = bumpBranch.exec(ref);
  if (match === null) return undefined;
  const tool = match[1];
  const major = match[2];
  const minor = match[3];
  const patch = match[4];
  if (tool === undefined || major === undefined || minor === undefined || patch === undefined) {
    return undefined;
  }
  return { tool, version: `${major}.${minor}.${patch}` };
}

function main(): void {
  const defaultBranch = process.env.DEFAULT_BRANCH;
  if (defaultBranch === undefined || defaultBranch.length === 0) {
    process.stderr.write("DEFAULT_BRANCH is required\n");
    process.exit(1);
  }
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    process.stderr.write("invalid pull list\n");
    process.exit(1);
  }
  const plan = parseMergedPulls(value, defaultBranch);
  switch (plan.kind) {
    case "skip":
      process.stdout.write("skip\n");
      return;
    case "publish":
      process.stdout.write(`publish ${plan.tool} ${plan.version}\n`);
      return;
    case "reject":
      process.stderr.write(`${plan.message}\n`);
      process.exit(1);
      return;
    default: {
      const exhaustive: never = plan;
      process.stderr.write("unexpected plan\n");
      process.exit(1);
      return exhaustive;
    }
  }
}

function invokedAsCli(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (invokedAsCli()) main();
