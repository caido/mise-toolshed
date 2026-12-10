import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { classify, skipDirectory } from "../../shared/src/classify-path.js";
import type { Finding } from "../../shared/src/types.js";
import { judgeMiseFiles, judgePnpmWorkspace, type MiseText } from "./judge.js";
import { judgeUvFile, type UvFileKind } from "./uv.js";

const PNPM_WORKSPACE = "pnpm-workspace.yaml";
const PYPROJECT = "pyproject.toml";
const UV_TOML = "uv.toml";

export function scan(cwd: string): readonly Finding[] {
  const mise: MiseText[] = [];
  return [...walk(cwd, cwd, mise), ...judgeMiseFiles(mise)].toSorted(byFinding);
}

function walk(cwd: string, directory: string, mise: MiseText[]): readonly Finding[] {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    const relative = path.relative(cwd, directory).split(path.sep).join("/") || ".";
    return [{ path: relative, line: 1, message: "directory is not readable" }];
  }
  entries = entries.toSorted((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
  );
  return entries.flatMap((entry) => {
    if (entry.isSymbolicLink()) return [];
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (skipDirectory(entry.name)) return [];
      return walk(cwd, full, mise);
    }
    if (!entry.isFile()) return [];
    const relative = path.relative(cwd, full).split(path.sep).join("/");
    const uvKind = uvFileKind(entry.name);
    const generated = uvKind !== undefined && isMiseGeneratedUvConfig(full);
    if (entry.name !== PNPM_WORKSPACE && uvKind === undefined && classify(relative) !== "mise") {
      return [];
    }
    try {
      const text = readFileSync(full, "utf8");
      if (entry.name === PNPM_WORKSPACE) return judgePnpmWorkspace(relative, text);
      if (uvKind !== undefined) {
        if (classify(relative) === "mise") mise.push({ path: relative, text });
        if (generated) return [];
        return judgeUvFile(relative, text, uvKind);
      }
      mise.push({ path: relative, text });
      return [];
    } catch {
      return [{ path: relative, line: 1, message: unreadableMessage(entry.name) }];
    }
  });
}

function uvFileKind(name: string): UvFileKind | undefined {
  if (name === PYPROJECT) return "pyproject";
  if (name === UV_TOML) return "uv";
  return undefined;
}

function isMiseGeneratedUvConfig(full: string): boolean {
  const parts = path.resolve(full).split(path.sep);
  for (let index = 0; index < parts.length - 2; index++) {
    if (parts[index] === ".mise" && parts[index + 1] === "locks") return true;
  }
  return false;
}

function unreadableMessage(name: string): string {
  if (name === PNPM_WORKSPACE) return "pnpm-workspace is not valid";
  if (name === PYPROJECT) return "pyproject is not valid";
  if (name === UV_TOML) return "uv is not valid";
  return "mise is not valid";
}

function byFinding(left: Finding, right: Finding): number {
  if (left.path !== right.path) return left.path < right.path ? -1 : 1;
  if (left.line !== right.line) return left.line - right.line;
  if (left.message !== right.message) return left.message < right.message ? -1 : 1;
  return 0;
}
