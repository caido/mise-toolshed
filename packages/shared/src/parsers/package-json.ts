import { parseRecord, parseString } from "../parse-unknown.js";
import { installSites } from "../shell-commands.js";
import type { ParsedFile, PinSite } from "../types.js";
import { unreadable } from "../unreadable-file.js";
import { jsonKeyLines, parseJson } from "./json.js";

export function parsePackageJson(relativePath: string, text: string): ParsedFile {
  let parsed: unknown;
  try {
    parsed = parseJson(text);
  } catch {
    return unreadable(relativePath, "package-json");
  }
  const record = parseRecord(parsed);
  if (record === undefined) return unreadable(relativePath, "package-json");
  const lines = jsonKeyLines(text);
  if (lines === undefined) return unreadable(relativePath, "package-json");
  if ("packageManager" in record && parseString(record.packageManager) === undefined) {
    return unreadable(relativePath, "package-json");
  }
  const sites: PinSite[] = [];
  for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const sectionRecord = parseRecord(record[section]);
    if (sectionRecord === undefined) continue;
    for (const [name, spec] of Object.entries(sectionRecord)) {
      const specText = parseString(spec);
      if (specText === undefined) continue;
      sites.push({
        kind: "dependency",
        family: "npm",
        name,
        spec: specText,
        path: relativePath,
        line: lines.get(`${section}\0${name}`) ?? 1,
      });
    }
  }
  const packageManager = parseString(record.packageManager);
  if (packageManager !== undefined) {
    sites.push({
      kind: "dependency",
      family: "package-manager",
      name: "packageManager",
      spec: packageManager,
      path: relativePath,
      line: lines.get("packageManager") ?? 1,
    });
  }
  const scripts = parseRecord(record.scripts);
  if (scripts !== undefined) {
    for (const [name, command] of Object.entries(scripts)) {
      const commandText = parseString(command);
      if (commandText === undefined) continue;
      const line = lines.get(`scripts\0${name}`) ?? 1;
      sites.push(...installSites(relativePath, line, commandText, [], true));
    }
  }
  return { sites, miseUvLocked: false, npmrcFrozen: false };
}
