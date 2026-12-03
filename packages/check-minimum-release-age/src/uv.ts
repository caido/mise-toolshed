import {
  braceDelta,
  multilineDelimiterEnd,
  openTomlMultiline,
  quotedSpan,
  tomlAssignment,
  tomlHeader,
  tomlHeaderComponents,
  tomlStringValue,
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

type AgeTarget = {
  readonly role: "global" | "other";
  readonly line: number;
  readonly key: string;
};

type Container = { readonly depth: number; readonly multiline: '"' | "'" | null };

const CLOSED: Container = { depth: 0, multiline: null };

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
  let headerParts: readonly string[] = [];
  let braceDepth = 0;
  let packageDepth = 0;
  let container = CLOSED;
  let multiline: '"' | "'" | null = null;
  let multilineTarget: AgeTarget | undefined;
  let multilineText = "";
  let age: UvAge | undefined;
  const otherAges = new Map<string, UvAge>();
  const packageLines: number[] = [];
  let openPackageLine: number | undefined;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const lineNo = index + 1;
    if (container.depth > 0 || container.multiline !== null) {
      container = readContainer(line, container);
      continue;
    }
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
          recordAge(
            multilineTarget,
            { line: multilineTarget.line, value: `${multilineText}${closed}`.trim() },
            (next) => {
              age = next;
            },
            otherAges,
          );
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
      const parsed = tomlHeaderComponents(header.name);
      headerParts = parsed ?? [header.name];
      section = parsed === undefined ? "other" : sectionOf(kind, parsed, header.array);
      continue;
    }
    const assignment = tomlAssignment(line);
    if (assignment === undefined) continue;
    const parts = [...headerParts, ...assignment.key.split(".")];
    if (section === "package" || packageShape(parts) === "entry") notePackage(packageLines, lineNo);
    if (packageShape(parts) === "table") {
      const opened = readPackageAssignment(assignment.value, lineNo);
      if (opened.line !== undefined) notePackage(packageLines, opened.line);
      packageDepth = opened.depth;
      openPackageLine = opened.depth > 0 ? lineNo : undefined;
    } else {
      const role = ageRole(kind, section, parts);
      const identity = parts.join("\0");
      const opened = openTomlMultiline(assignment.value);
      if (opened) {
        if (role !== undefined) {
          multilineTarget = { role, line: lineNo, key: identity };
          multilineText = multilineRest(assignment.value, opened);
        }
        multiline = opened;
        continue;
      } else if (role === "global") {
        age = { line: lineNo, value: tomlStringValue(assignment.value) };
      } else if (role === "other") {
        otherAges.set(identity, { line: lineNo, value: tomlStringValue(assignment.value) });
      }
    }
    const next = readContainer(assignment.value, CLOSED);
    if (next.depth > 0) container = next;
    if (container.depth > 0 || packageDepth > 0) continue;
    const depth = braceDelta(assignment.value);
    if (depth > 0) braceDepth = depth;
  }
  if (multilineTarget !== undefined) {
    recordAge(
      multilineTarget,
      { line: multilineTarget.line, value: undefined },
      (next) => {
        age = next;
      },
      otherAges,
    );
  }
  return {
    age,
    otherAges: [...otherAges.values()].sort((left, right) => left.line - right.line),
    packageLines,
  };
}

function recordAge(
  target: AgeTarget,
  recorded: UvAge,
  setGlobal: (age: UvAge) => void,
  otherAges: Map<string, UvAge>,
): void {
  if (target.role === "global") setGlobal(recorded);
  else otherAges.set(target.key, recorded);
}

function readContainer(text: string, start: Container): Container {
  let depth = start.depth;
  let multiline = start.multiline;
  let index = 0;
  while (index < text.length) {
    if (multiline) {
      const end = multilineDelimiterEnd(text, index, multiline);
      if (end === undefined) return { depth, multiline };
      index = end + 3;
      multiline = null;
      continue;
    }
    const ch = text[index] ?? "";
    if ((ch === '"' || ch === "'") && text.startsWith(ch + ch + ch, index)) {
      const end = multilineDelimiterEnd(text, index + 3, ch);
      if (end === undefined) return { depth, multiline: ch };
      index = end + 3;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const span = quotedSpan(text, index);
      if (span === undefined) return { depth, multiline };
      index = span.end;
      continue;
    }
    if (ch === "#") break;
    if (ch === "[") depth += 1;
    else if (ch === "]") depth = Math.max(0, depth - 1);
    index += 1;
  }
  return { depth, multiline };
}

function closeMultiline(line: string, quote: '"' | "'"): string | undefined {
  const end = multilineDelimiterEnd(line, 0, quote);
  if (end === undefined) return undefined;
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

function sectionOf(kind: UvFileKind, parts: readonly string[], array: boolean): UvSection {
  const last = parts[parts.length - 1];
  if (last === "exclude-newer-package") return "package";
  if (kind === "pyproject") {
    if (array) return "other";
    if (parts.length === 2 && parts[0] === "tool" && parts[1] === "uv") return "toolUv";
    if (parts.length === 1 && parts[0] === "tool") return "tool";
    return "other";
  }
  return "other";
}

function ageRole(
  kind: UvFileKind,
  section: UvSection,
  parts: readonly string[],
): "global" | "other" | undefined {
  if (parts[parts.length - 1] !== "exclude-newer") return undefined;
  if (kind === "uv") return section === "root" && parts.length === 1 ? "global" : "other";
  const toolUv = parts.length === 3 && parts[0] === "tool" && parts[1] === "uv";
  if (toolUv && (section === "root" || section === "tool" || section === "toolUv")) return "global";
  return "other";
}

function packageShape(parts: readonly string[]): "table" | "entry" | undefined {
  const at = parts.lastIndexOf("exclude-newer-package");
  if (at === -1) return undefined;
  return at === parts.length - 1 ? "table" : "entry";
}

function notePackage(lines: number[], line: number): void {
  if (!lines.includes(line)) lines.push(line);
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
