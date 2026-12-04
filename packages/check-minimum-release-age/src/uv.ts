import {
  braceDelta,
  multilineDelimiterEnd,
  openTomlMultiline,
  parseBasicText,
  parseTomlKey,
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

type InlineEntry = { readonly parts: readonly string[]; readonly value: string };

type InlineFrame = { prefix: readonly string[]; depth: number };

const CLOSED: Container = { depth: 0, multiline: null };

export function judgeUvFile(
  relativePath: string,
  text: string,
  kind: UvFileKind,
): readonly Finding[] {
  const read = parseUv(text, kind);
  const findings: Finding[] = [];
  if (read.age === undefined) findings.push(finding(relativePath, 1, NOT_SET));
  else if (!isAtLeastSevenDays(read.age.value)) {
    findings.push(finding(relativePath, read.age.line, TOO_LOW));
  }
  for (const age of read.otherAges) {
    if (!isAtLeastSevenDays(age.value)) findings.push(finding(relativePath, age.line, TOO_LOW));
  }
  for (const line of read.packageLines) findings.push(finding(relativePath, line, PACKAGE_SET));
  return findings;
}

function isAtLeastSevenDays(value: string | undefined): boolean {
  if (value === undefined) return false;
  const age = parseUvAge(value);
  return age.kind === "duration" && age.milliseconds >= SEVEN_DAYS_MS;
}

function parseUv(text: string, kind: UvFileKind): UvRead {
  let section: UvSection = "root";
  let headerParts: readonly string[] = [];
  let arrayElement: number | undefined;
  let arrayHeader: readonly string[] = [];
  const arrayElements = new Map<string, number>();
  let pendingValue: { readonly parts: readonly string[]; readonly line: number } | undefined;
  let braceDepth = 0;
  const frames: InlineFrame[] = [];
  let container = CLOSED;
  let multiline: '"' | "'" | null = null;
  let multilineTarget: AgeTarget | undefined;
  let multilineText = "";
  let age: UvAge | undefined;
  const otherAges = new Map<string, UvAge>();
  const packageLines: number[] = [];

  function remember(target: AgeTarget, recorded: UvAge): void {
    if (target.role === "global") age = recorded;
    else otherAges.set(target.key, recorded);
  }

  function toAgeIdentity(parts: readonly string[]): string {
    const base = parts.map((part) => `${part.length}:${part}`).join("/");
    return arrayElement === undefined ? base : `${base}@${arrayElement}`;
  }

  function applyKey(
    prefix: readonly string[],
    keyParts: readonly string[],
    value: string,
    lineNo: number,
    allowHang = true,
  ): void {
    const parts = [...prefix, ...keyParts];
    if (allowHang && value.trim() === "") {
      pendingValue = { parts, line: lineNo };
      return;
    }
    if (section === "package" || packageShape(parts) === "entry") notePackage(packageLines, lineNo);
    const entries = parseInlineEntries(value);
    if (entries !== undefined) {
      const role = ageRole(kind, section, parts);
      if (role !== undefined) {
        remember(
          { role, line: lineNo, key: toAgeIdentity(parts) },
          { line: lineNo, value: undefined },
        );
      }
      const nested = entries.reduce((sum, entry) => sum + openInlineDepth(entry.value), 0);
      const depth = braceDelta(value) - nested;
      if (depth > 0) frames.push({ prefix: parts, depth });
      for (const entry of entries) applyKey(parts, entry.parts, entry.value, lineNo);
      return;
    }
    if (packageShape(parts) === "table") {
      notePackage(packageLines, lineNo);
      return;
    }
    const role = ageRole(kind, section, parts);
    const identity = toAgeIdentity(parts);
    const opened = openTomlMultiline(value);
    if (opened) {
      if (role !== undefined) {
        multilineTarget = { role, line: lineNo, key: identity };
        multilineText = multilineRest(value, opened);
      }
      multiline = opened;
      return;
    }
    if (role === "global") age = { line: lineNo, value: tomlStringValue(value) };
    else if (role === "other") {
      otherAges.set(identity, { line: lineNo, value: tomlStringValue(value) });
    }
    const next = parseContainer(value, CLOSED);
    if (next.depth > 0) container = next;
    else if (braceDelta(value) > 0) braceDepth = braceDelta(value);
  }

  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const lineNo = index + 1;
    if (container.depth > 0 || container.multiline !== null) {
      container = parseContainer(line, container);
      continue;
    }
    if (multiline) {
      const end = multilineDelimiterEnd(line, 0, multiline);
      if (end !== undefined) {
        const closed = line.slice(0, end);
        if (multilineTarget !== undefined) {
          const raw = `${multilineText}${closed}`.trim();
          const decoded = multiline === '"' ? parseBasicText(raw) : raw;
          remember(multilineTarget, {
            line: multilineTarget.line,
            value: decoded ?? raw,
          });
        }
        const tail = line.slice(end + 3);
        multiline = null;
        multilineTarget = undefined;
        multilineText = "";
        if (frames.length > 0) closeFrames(frames, braceDelta(tail));
        continue;
      }
      if (multilineTarget !== undefined) multilineText += `${line}\n`;
      continue;
    }
    if (pendingValue !== undefined) {
      const trimmed = line.trim();
      if (trimmed === "" || trimmed.startsWith("#")) continue;
      const hung = pendingValue;
      pendingValue = undefined;
      if (trimmed.startsWith("{")) {
        applyKey([], hung.parts, line, lineNo, false);
        continue;
      }
      applyKey([], hung.parts, "", hung.line, false);
    }
    const frame = frames.at(-1);
    if (frame !== undefined) {
      const before = frames.length;
      const assignment = tomlAssignment(line);
      if (assignment !== undefined)
        applyKey(frame.prefix, assignment.parts, assignment.value, lineNo);
      if (frames.length === before) closeFrames(frames, braceDelta(line));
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
      if (header.array && parsed !== undefined) {
        const name = parsed.join("\0");
        const next = arrayElements.get(name) ?? 0;
        arrayElements.set(name, next + 1);
        arrayHeader = parsed;
        arrayElement = next;
      } else if (parsed === undefined || !isArraySubtable(parsed, arrayHeader)) {
        arrayHeader = [];
        arrayElement = undefined;
      }
      continue;
    }
    const assignment = tomlAssignment(line);
    if (assignment === undefined) continue;
    applyKey(headerParts, assignment.parts, assignment.value, lineNo);
  }
  if (pendingValue !== undefined) applyKey([], pendingValue.parts, "", pendingValue.line, false);
  if (multilineTarget !== undefined) {
    remember(multilineTarget, { line: multilineTarget.line, value: undefined });
  }
  return {
    age,
    otherAges: [...otherAges.values()].sort((left, right) => left.line - right.line),
    packageLines,
  };
}

function parseContainer(text: string, start: Container): Container {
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

function openInlineDepth(value: string): number {
  if (!value.trimStart().startsWith("{")) return 0;
  return Math.max(0, braceDelta(value));
}

function isArraySubtable(parts: readonly string[], header: readonly string[]): boolean {
  if (header.length === 0 || parts.length <= header.length) return false;
  return header.every((part, index) => parts[index] === part);
}

function multilineRest(value: string, quote: '"' | "'"): string {
  const token = quote === '"' ? '"""' : "'''";
  const at = value.indexOf(token);
  if (at === -1) return "";
  const rest = value.slice(at + token.length);
  return rest.length === 0 ? "" : `${rest}\n`;
}

function closeFrames(frames: InlineFrame[], delta: number): void {
  if (delta >= 0) {
    const top = frames.at(-1);
    if (top !== undefined) top.depth += delta;
    return;
  }
  let remaining = -delta;
  while (remaining > 0) {
    const top = frames.at(-1);
    if (top === undefined) return;
    if (top.depth > remaining) {
      top.depth -= remaining;
      return;
    }
    remaining -= top.depth;
    frames.pop();
  }
}

function parseInlineEntries(value: string): readonly InlineEntry[] | undefined {
  let index = getPastSpace(value, 0);
  if (value[index] !== "{") return undefined;
  index += 1;
  const entries: InlineEntry[] = [];
  while (index < value.length) {
    index = getPastSpace(value, index);
    const ch = value[index];
    if (ch === undefined || ch === "}" || ch === "#") break;
    if (ch === ",") {
      index += 1;
      continue;
    }
    const key = parseTomlKey(value, index);
    if (key === undefined) break;
    index = getPastSpace(value, key.end);
    if (value[index] !== "=") break;
    index = getPastSpace(value, index + 1);
    const entryValue = parseInlineValue(value, index);
    if (entryValue === undefined) break;
    entries.push({ parts: key.parts, value: entryValue.text });
    index = entryValue.end;
  }
  return entries;
}

function parseInlineValue(
  value: string,
  start: number,
): { readonly text: string; readonly end: number } | undefined {
  const ch = value[start] ?? "";
  if ((ch === '"' || ch === "'") && value.startsWith(ch + ch + ch, start)) {
    const end = multilineDelimiterEnd(value, start + 3, ch);
    if (end === undefined) return { text: value.slice(start), end: value.length };
    return { text: value.slice(start, end + 3), end: end + 3 };
  }
  if (ch === '"' || ch === "'") {
    const span = quotedSpan(value, start);
    if (span === undefined) return { text: value.slice(start), end: value.length };
    return { text: value.slice(start, span.end), end: span.end };
  }
  if (ch === "{" || ch === "[") {
    const end = getNestEnd(value, start);
    return { text: value.slice(start, end), end };
  }
  let index = start;
  while (index < value.length) {
    const current = value[index] ?? "";
    if (current === "," || current === "}" || current === "#" || current === "\n") break;
    index += 1;
  }
  return { text: value.slice(start, index).trim(), end: index };
}

function getNestEnd(value: string, start: number): number {
  const stack: string[] = [];
  let quote: '"' | "'" | null = null;
  for (let index = start; index < value.length; index += 1) {
    const ch = value[index] ?? "";
    if (quote) {
      if (quote === '"' && ch === "\\") {
        index += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if ((ch === '"' || ch === "'") && value.startsWith(ch + ch + ch, index)) {
      const end = multilineDelimiterEnd(value, index + 3, ch);
      if (end === undefined) return value.length;
      index = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#") {
      while (index + 1 < value.length && value[index + 1] !== "\n") index += 1;
      continue;
    }
    if (ch === "{" || ch === "[") {
      stack.push(ch === "{" ? "}" : "]");
      continue;
    }
    if ((ch === "}" || ch === "]") && stack.at(-1) === ch) {
      stack.pop();
      if (stack.length === 0) return index + 1;
    }
  }
  return value.length;
}

function getPastSpace(value: string, start: number): number {
  let index = start;
  while (value[index] === " " || value[index] === "\t") index += 1;
  return index;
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

function finding(path: string, line: number, message: string): Finding {
  return { path, line, message };
}
