import { parse } from "smol-toml";
import { isTomlTable, parseTomlKeys, type TomlKeys } from "./toml-keys.js";
import type { DependencySite, ParsedFile, PinSite } from "./types.js";
import { unreadable } from "./unreadable-file.js";

export function parsePyproject(relativePath: string, text: string): ParsedFile {
  let document: unknown;
  try {
    document = parse(text);
  } catch {
    return unreadable(relativePath, "pyproject");
  }
  const keys = parseTomlKeys(text);
  if (!isTomlTable(document) || keys?.kind !== "table")
    return unreadable(relativePath, "pyproject");
  const sites: PinSite[] = [];
  if (!pushProject(sites, document, keys, relativePath))
    return unreadable(relativePath, "pyproject");
  return { sites, miseUvLocked: false, npmrcFrozen: false };
}

function pushProject(
  sites: PinSite[],
  document: Record<string, unknown>,
  keys: Extract<TomlKeys, { kind: "table" }>,
  relativePath: string,
): boolean {
  const project = document.project;
  const projectKeys = keys.entries.get("project");
  if (project !== undefined || projectKeys !== undefined) {
    if (!isTomlTable(project) || projectKeys?.kind !== "table") return false;
    if (
      !pushGroup(sites, project.dependencies, projectKeys.entries.get("dependencies"), relativePath)
    ) {
      return false;
    }
    if (
      !pushGroups(
        sites,
        project["optional-dependencies"],
        projectKeys.entries.get("optional-dependencies"),
        relativePath,
      )
    ) {
      return false;
    }
  }
  return pushGroups(
    sites,
    document["dependency-groups"],
    keys.entries.get("dependency-groups"),
    relativePath,
  );
}

function pushGroups(
  sites: PinSite[],
  value: unknown,
  spot: TomlKeys | undefined,
  relativePath: string,
): boolean {
  if (value === undefined && spot === undefined) return true;
  if (!isTomlTable(value) || spot?.kind !== "table") return false;
  for (const name of Object.keys(value)) {
    if (!pushGroup(sites, value[name], spot.entries.get(name), relativePath)) return false;
  }
  return true;
}

function pushGroup(
  sites: PinSite[],
  value: unknown,
  spot: TomlKeys | undefined,
  relativePath: string,
): boolean {
  if (value === undefined && spot === undefined) return true;
  if (!Array.isArray(value) || spot?.kind !== "array" || value.length !== spot.items.length)
    return false;
  for (let index = 0; index < value.length; index += 1) {
    const spec = value[index];
    const item = spot.items[index];
    if (typeof spec !== "string" || item?.kind !== "scalar") return false;
    sites.push(pythonSite(relativePath, item.line, spec));
  }
  return true;
}

function pythonSite(relativePath: string, line: number, spec: string): DependencySite {
  return {
    kind: "dependency",
    family: "python",
    name: pythonPackageName(spec),
    spec,
    path: relativePath,
    line,
  };
}

function pythonPackageName(spec: string): string {
  const splitAt = spec.indexOf(";");
  const left = (splitAt === -1 ? spec : spec.slice(0, splitAt)).trim();
  const at = left.indexOf(" @ ");
  const head = (at === -1 ? left : left.slice(0, at)).trim();
  const match = /^([A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?)/.exec(head);
  return match?.[1] ?? head;
}
