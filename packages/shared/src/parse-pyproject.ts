import { parseString } from "./parse-unknown.js";
import { getTomlKeyLine, isTomlTable, parseToml } from "./parsers/toml.js";
import type { DependencySite, ParsedFile, PinSite } from "./types.js";
import { unreadable } from "./unreadable-file.js";

export function parsePyproject(relativePath: string, text: string): ParsedFile {
  let document: unknown;
  try {
    document = parseToml(text);
  } catch {
    return unreadable(relativePath, "pyproject");
  }
  if (!isTomlTable(document)) return unreadable(relativePath, "pyproject");
  const sites: PinSite[] = [];
  if (!pushProject(sites, document, text, relativePath))
    return unreadable(relativePath, "pyproject");
  return { sites, miseUvLocked: false, npmrcFrozen: false };
}

function pushProject(
  sites: PinSite[],
  document: Record<string, unknown>,
  text: string,
  relativePath: string,
): boolean {
  const project = document.project;
  if (project !== undefined) {
    if (!isTomlTable(project)) return false;
    if (!pushGroup(sites, project.dependencies, text, relativePath, "dependencies", "[project]")) {
      return false;
    }
    if (
      !pushGroups(
        sites,
        project["optional-dependencies"],
        text,
        relativePath,
        "[project.optional-dependencies]",
      )
    ) {
      return false;
    }
  }
  return pushGroups(
    sites,
    document["dependency-groups"],
    text,
    relativePath,
    "[dependency-groups]",
  );
}

function pushGroups(
  sites: PinSite[],
  value: unknown,
  text: string,
  relativePath: string,
  header: string,
): boolean {
  if (value === undefined) return true;
  if (!isTomlTable(value)) return false;
  for (const name of Object.keys(value)) {
    if (!pushGroup(sites, value[name], text, relativePath, name, header)) return false;
  }
  return true;
}

function pushGroup(
  sites: PinSite[],
  value: unknown,
  text: string,
  relativePath: string,
  key: string,
  header: string,
): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value)) return false;
  const line = getTomlKeyLine(text, key, header);
  for (const spec of value) {
    const specText = parseString(spec);
    if (specText === undefined) return false;
    sites.push(pythonSite(relativePath, line, specText));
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
