import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync, readlinkSync } from "node:fs";
import path from "node:path";
import {
  buildFileFindings,
  toSortedFindings,
  type LineFinding,
  type TrackedBody,
} from "./findings.js";
import type { LineLimit } from "./parse-argv.js";
import { setupRustParser } from "./rust-parser.js";
import { isSelectedPath, type FileSelection } from "./select-path.js";

const GIT_LS_FILES_MAX_BUFFER = 64 * 1024 * 1024;

export type TrackedFindings =
  | { readonly kind: "findings"; readonly findings: readonly LineFinding[] }
  | { readonly kind: "error"; readonly message: string };

export async function getTrackedFindings(input: {
  readonly cwd: string;
  readonly limit: LineLimit;
  readonly selection: FileSelection;
}): Promise<TrackedFindings> {
  const listed = getTrackedPaths(input.cwd);
  if (listed.kind === "error") return listed;
  await setupRustParser();
  const findings: LineFinding[] = [];
  for (const relativePath of listed.paths) {
    if (!isSelectedPath(relativePath, input.selection)) continue;
    const body = getTrackedBody({ cwd: input.cwd, relativePath });
    if (body === undefined || isBinaryBody(body)) continue;
    findings.push(...buildFileFindings(body, input.limit));
  }
  return { kind: "findings", findings: toSortedFindings(findings) };
}

function isBinaryBody(body: TrackedBody): boolean {
  return body.kind === "bytes" && body.bytes.includes(0);
}

function getTrackedPaths(
  cwd: string,
):
  | { readonly kind: "paths"; readonly paths: readonly string[] }
  | { readonly kind: "error"; readonly message: string } {
  const result = spawnSync("git", ["-C", cwd, "ls-files", "-z"], {
    encoding: "buffer",
    maxBuffer: GIT_LS_FILES_MAX_BUFFER,
  });
  if (result.error !== undefined) return { kind: "error", message: "git ls-files failed" };
  if (result.status !== 0) {
    const stderr = result.stderr?.toString("utf8") ?? "";
    if (stderr.includes("not a git repository"))
      return { kind: "error", message: "not a git repository" };
    return { kind: "error", message: "git ls-files failed" };
  }
  const paths = (result.stdout?.toString("utf8") ?? "")
    .split("\0")
    .filter((relativePath) => relativePath.length > 0);
  return { kind: "paths", paths };
}

function getTrackedBody(input: { cwd: string; relativePath: string }): TrackedBody | undefined {
  const full = path.join(input.cwd, input.relativePath);
  try {
    const stats = lstatSync(full);
    if (stats.isSymbolicLink()) {
      return {
        kind: "bytes",
        path: input.relativePath,
        bytes: Buffer.from(readlinkSync(full)),
      };
    }
    if (stats.isDirectory()) return undefined;
    if (!stats.isFile()) return { kind: "unreadable", path: input.relativePath };
    return { kind: "bytes", path: input.relativePath, bytes: readFileSync(full) };
  } catch {
    return { kind: "unreadable", path: input.relativePath };
  }
}
