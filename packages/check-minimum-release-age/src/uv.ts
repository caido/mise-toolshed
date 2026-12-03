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

type UvSection = "root" | "tool" | "uv" | "package" | "other";

type UvAge = { readonly line: number; readonly value: string | undefined };

type UvRead = {
  readonly age: UvAge | undefined;
  readonly packageLine: number | undefined;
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
  if (read.packageLine !== undefined)
    findings.push(finding(relativePath, read.packageLine, PACKAGE_SET));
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
  let age: UvAge | undefined;
  let packageLine: number | undefined;
  let openPackageLine: number | undefined;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const lineNo = index + 1;
    if (packageDepth > 0) {
      if (tableHasEntry(line, packageDepth)) packageLine ??= openPackageLine ?? lineNo;
      packageDepth += braceDelta(line);
      if (packageDepth < 0) packageDepth = 0;
      if (packageDepth === 0) openPackageLine = undefined;
      continue;
    }
    if (multiline) {
      if (line.includes(multiline === '"' ? '"""' : "'''")) multiline = null;
      continue;
    }
    if (braceDepth > 0) {
      braceDepth += braceDelta(line);
      if (braceDepth < 0) braceDepth = 0;
      continue;
    }
    const header = tomlHeader(line);
    if (header !== undefined) {
      section = sectionOf(kind, header.name, header.array);
      continue;
    }
    const assignment = tomlAssignment(line);
    if (assignment === undefined) continue;
    if (section === "package") packageLine ??= lineNo;
    if (isPackageKey(kind, section, assignment.key)) {
      const opened = readPackageAssignment(assignment.value, lineNo);
      if (opened.line !== undefined) packageLine ??= opened.line;
      packageDepth = opened.depth;
      openPackageLine = opened.depth > 0 ? lineNo : undefined;
      continue;
    }
    const selected = isAgeKey(kind, section, assignment.key);
    const opened = openTomlMultiline(assignment.value);
    if (opened) {
      if (selected) age = { line: lineNo, value: undefined };
      multiline = opened;
      continue;
    }
    if (selected) age = { line: lineNo, value: tomlStringValue(assignment.value) };
    const depth = braceDelta(assignment.value);
    if (depth > 0) braceDepth = depth;
  }
  return { age, packageLine };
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
  if (kind === "pyproject") {
    if (name === "tool.uv.exclude-newer-package") return "package";
    if (array) return "other";
    if (name === "tool.uv") return "uv";
    if (name === "tool") return "tool";
    return "other";
  }
  if (name === "exclude-newer-package") return "package";
  return "other";
}

function isAgeKey(kind: UvFileKind, section: UvSection, key: string): boolean {
  if (kind === "uv") return section === "root" && key === "exclude-newer";
  if (section === "root" && key === "tool.uv.exclude-newer") return true;
  if (section === "tool" && key === "uv.exclude-newer") return true;
  return section === "uv" && key === "exclude-newer";
}

function isPackageKey(kind: UvFileKind, section: UvSection, key: string): boolean {
  if (kind === "uv") return section === "root" && key === "exclude-newer-package";
  if (section === "root" && key === "tool.uv.exclude-newer-package") return true;
  if (section === "tool" && key === "uv.exclude-newer-package") return true;
  return section === "uv" && key === "exclude-newer-package";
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
