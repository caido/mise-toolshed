import {
  braceDelta,
  openTomlMultiline,
  tomlAssignment,
  tomlHeader,
  tomlStringValue,
  unquoteTomlKey,
} from "../../shared/src/toml-scan.js";
import type { Finding } from "../../shared/src/types.js";
import { parseUvAge, SEVEN_DAYS_MS } from "./duration.js";

const NOT_SET = "exclude-newer is not set";
const TOO_LOW = "exclude-newer must be at least 7 days";
const PACKAGE_SET = "exclude-newer-package is set";

export type UvFileKind = "pyproject" | "uv";

type UvSection = "root" | "tool" | "toolUv" | "package" | "other";

type UvAge = { readonly line: number; readonly value: string | undefined };

type UvRead = {
  readonly age: UvAge | undefined;
  readonly otherAges: readonly UvAge[];
  readonly packageLines: readonly number[];
};

export function judgeUvFile(
  relativePath: string,
  text: string,
  kind: UvFileKind,
): readonly Finding[] {
  const read = readUv(text, kind);
  const findings: Finding[] = [];
  if (read.age === undefined) findings.push(finding(relativePath, 1, NOT_SET));
  else if (!ageCoversSevenDays(read.age.value)) {
    findings.push(finding(relativePath, read.age.line, TOO_LOW));
  }
  for (const age of read.otherAges) {
    if (!ageCoversSevenDays(age.value)) findings.push(finding(relativePath, age.line, TOO_LOW));
  }
  for (const line of read.packageLines) findings.push(finding(relativePath, line, PACKAGE_SET));
  return findings;
}

function ageCoversSevenDays(value: string | undefined): boolean {
  if (value === undefined) return false;
  const age = parseUvAge(value);
  return age.kind === "duration" && age.milliseconds >= SEVEN_DAYS_MS;
}

function readUv(text: string, kind: UvFileKind): UvRead {
  let section: UvSection = "root";
  let braceDepth = 0;
  let packageDepth = 0;
  let multiline: '"' | "'" | null = null;
  let multilineTarget: AgeTarget | undefined;
  let multilineText = "";
  let age: UvAge | undefined;
  let pendingOther: UvAge | undefined;
  const otherAges: UvAge[] = [];
  const packageLines: number[] = [];
  let openPackageLine: number | undefined;
  const lines = text.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const lineNo = index + 1;
    if (packageDepth > 0) {
      if (tableHasEntry(line, packageDepth)) notePackage(packageLines, openPackageLine ?? lineNo);
      packageDepth += braceDelta(line);
      if (packageDepth < 0) packageDepth = 0;
      if (packageDepth === 0) openPackageLine = undefined;
      continue;
    }
    if (multiline) {
      const closed = closeMultiline(line, multiline);
      if (closed !== undefined) {
        if (multilineTarget !== undefined) {
          const value = `${multilineText}${closed}`.trim();
          const recorded = { line: multilineTarget.line, value };
          if (multilineTarget.role === "global") age = recorded;
          else pendingOther = recorded;
        }
        multiline = null;
        multilineTarget = undefined;
        multilineText = "";
        continue;
      }
      if (multilineTarget !== undefined) multilineText += `${line}\n`;
      continue;
    }
    if (braceDepth > 0) {
      braceDepth += braceDelta(line);
      if (braceDepth < 0) braceDepth = 0;
      continue;
    }
    const header = tomlHeader(line);
    if (header !== undefined) {
      takeOther(otherAges, pendingOther);
      pendingOther = undefined;
      section = sectionOf(kind, header.name, header.array);
      continue;
    }
    const assignment = tomlAssignment(line);
    if (assignment === undefined) continue;
    if (section === "package") notePackage(packageLines, lineNo);
    if (isPackageKey(assignment.key)) {
      const opened = readPackageAssignment(assignment.value, lineNo);
      if (opened.line !== undefined) notePackage(packageLines, opened.line);
      packageDepth = opened.depth;
      openPackageLine = opened.depth > 0 ? lineNo : undefined;
      continue;
    }
    const role = ageRole(kind, section, assignment.key);
    const opened = openTomlMultiline(assignment.value);
    if (opened) {
      if (role !== undefined) {
        multilineTarget = { role, line: lineNo };
        multilineText = multilineRest(assignment.value, opened);
      }
      multiline = opened;
      continue;
    }
    if (role === "global") age = { line: lineNo, value: tomlStringValue(assignment.value) };
    if (role === "other") pendingOther = { line: lineNo, value: tomlStringValue(assignment.value) };
    const depth = braceDelta(assignment.value);
    if (depth > 0) braceDepth = depth;
  }
  if (multilineTarget !== undefined) {
    const recorded = { line: multilineTarget.line, value: undefined };
    if (multilineTarget.role === "global") age = recorded;
    else pendingOther = recorded;
  }
  takeOther(otherAges, pendingOther);
  return { age, otherAges, packageLines };
}

type AgeTarget = { readonly role: "global" | "other"; readonly line: number };

function takeOther(otherAges: UvAge[], pending: UvAge | undefined): void {
  if (pending !== undefined) otherAges.push(pending);
}

function notePackage(lines: number[], line: number): void {
  if (!lines.includes(line)) lines.push(line);
}

function closeMultiline(line: string, quote: '"' | "'"): string | undefined {
  const token = quote === '"' ? '"""' : "'''";
  const end = line.indexOf(token);
  if (end === -1) return undefined;
  return line.slice(0, end);
}

function multilineRest(value: string, quote: '"' | "'"): string {
  const token = quote === '"' ? '"""' : "'''";
  const at = value.indexOf(token);
  return at === -1 ? "" : value.slice(at + token.length);
}

function readPackageAssignment(
  value: string,
  lineNo: number,
): { readonly line: number | undefined; readonly depth: number } {
  const opens = value.trimStart().startsWith("{");
  const depth = braceDelta(value);
  if (opens && depth > 0) {
    return { line: tableHasEntry(value, 0) ? lineNo : undefined, depth };
  }
  if (opens && !tableHasEntry(value, 0)) return { line: undefined, depth: 0 };
  return { line: lineNo, depth: 0 };
}

function sectionOf(kind: UvFileKind, headerName: string, array: boolean): UvSection {
  const name = unquoteTomlKey(headerName);
  if (name === "exclude-newer-package" || name.endsWith(".exclude-newer-package")) return "package";
  if (kind === "pyproject") {
    if (array) return "other";
    if (name === "tool.uv") return "toolUv";
    if (name === "tool") return "tool";
    return "other";
  }
  return "other";
}

function ageRole(
  kind: UvFileKind,
  section: UvSection,
  key: string,
): "global" | "other" | undefined {
  if (scopedKey(kind, section, key, "exclude-newer")) return "global";
  if (key === "exclude-newer" || key.endsWith(".exclude-newer")) return "other";
  return undefined;
}

function isPackageKey(key: string): boolean {
  return key === "exclude-newer-package" || key.endsWith(".exclude-newer-package");
}

function scopedKey(kind: UvFileKind, section: UvSection, key: string, name: string): boolean {
  if (kind === "uv") return section === "root" && key === name;
  if (section === "root" && key === `tool.uv.${name}`) return true;
  if (section === "tool" && key === `uv.${name}`) return true;
  return section === "toolUv" && key === name;
}

function tableHasEntry(value: string, startDepth: number): boolean {
  let quote: '"' | "'" | null = null;
  let depth = startDepth;
  for (let index = 0; index < value.length; index += 1) {
    const ch = value[index] ?? "";
    if (quote) {
      if (quote === '"' && ch === "\\") {
        index += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "#") {
      while (index + 1 < value.length && value[index + 1] !== "\n") index += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (depth > 0) return true;
      quote = ch;
      continue;
    }
    if (ch === "{") {
      depth += 1;
      continue;
    }
    if (ch === "}") {
      depth -= 1;
      continue;
    }
    if (depth > 0 && !/\s/.test(ch)) return true;
  }
  return false;
}

function finding(path: string, line: number, message: string): Finding {
  return { path, line, message };
}
