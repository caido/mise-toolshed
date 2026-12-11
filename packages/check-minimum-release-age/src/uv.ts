import { parseString } from "../../shared/src/parsers/parse-unknown.js";
import { getTomlKeyLine, isTomlTable, parseToml } from "../../shared/src/parsers/toml.js";
import type { Finding } from "../../shared/src/types.js";
import { parseUvAge, SEVEN_DAYS_MS } from "./duration.js";

const NOT_SET = "exclude-newer is not set";
const TOO_LOW = "exclude-newer must be at least 7 days";
const PACKAGE_SET = "exclude-newer-package is set";

export type UvFileKind = "pyproject" | "uv";

type AgeHit = { readonly line: number; readonly value: unknown };

export function judgeUvFile(
  relativePath: string,
  text: string,
  kind: UvFileKind,
): readonly Finding[] {
  let document: unknown;
  try {
    document = parseToml(text);
  } catch {
    return [finding(relativePath, 1, invalidMessage(kind))];
  }
  if (!isTomlTable(document)) return [finding(relativePath, 1, invalidMessage(kind))];
  const read = collectUv(document, text, kind);
  const findings: Finding[] = [];
  if (read.required === undefined) findings.push(finding(relativePath, 1, NOT_SET));
  else if (!isAtLeastSevenDays(read.required.value)) {
    findings.push(finding(relativePath, read.required.line, TOO_LOW));
  }
  for (const age of read.others) {
    if (!isAtLeastSevenDays(age.value)) findings.push(finding(relativePath, age.line, TOO_LOW));
  }
  for (const line of read.packages) findings.push(finding(relativePath, line, PACKAGE_SET));
  return findings;
}

function isAtLeastSevenDays(value: unknown): boolean {
  const text = parseString(value);
  if (text === undefined) return false;
  const age = parseUvAge(text);
  return age.kind === "duration" && age.milliseconds >= SEVEN_DAYS_MS;
}

type UvCollected = {
  required: AgeHit | undefined;
  others: AgeHit[];
  packages: number[];
};

function collectUv(value: unknown, text: string, kind: UvFileKind): UvCollected {
  const collected: UvCollected = { required: undefined, others: [], packages: [] };
  walkUv(value, text, [], kind, collected);
  return collected;
}

function walkUv(
  value: unknown,
  text: string,
  path: readonly string[],
  kind: UvFileKind,
  collected: UvCollected,
): void {
  if (Array.isArray(value)) {
    if (path.at(-1) !== "index") return;
    for (let index = 0; index < value.length; index += 1) {
      walkUv(value[index], text, [...path, String(index)], kind, collected);
    }
    return;
  }
  if (!isTomlTable(value)) return;
  for (const key of Object.keys(value)) {
    const child = value[key];
    const childPath = [...path, key];
    if (key === "exclude-newer") {
      const hit = { line: getTomlKeyLine(text, key, tableHeader(childPath)), value: child };
      if (isRequired(kind, childPath)) collected.required = hit;
      else collected.others.push(hit);
    }
    if (key === "exclude-newer-package" && isTomlTable(child) && Object.keys(child).length > 0) {
      collected.packages.push(getTomlKeyLine(text, key, ownHeader(childPath)));
    }
    walkUv(child, text, childPath, kind, collected);
  }
}

function ownHeader(path: readonly string[]): string | undefined {
  const names = path.filter((part) => !/^\d+$/.test(part));
  if (names.length === 0) return undefined;
  return `[${names.join(".")}]`;
}

function tableHeader(path: readonly string[]): string | undefined {
  const parents = path.slice(0, -1);
  if (parents.length === 0) return undefined;
  const array = /^\d+$/.test(parents[parents.length - 1] ?? "");
  const names = parents.filter((part) => !/^\d+$/.test(part));
  if (names.length === 0) return undefined;
  const body = names.join(".");
  return array ? `[[${body}]]` : `[${body}]`;
}

function isRequired(kind: UvFileKind, path: readonly string[]): boolean {
  if (kind === "uv") return path.length === 1 && path[0] === "exclude-newer";
  return path.length === 3 && path[0] === "tool" && path[1] === "uv" && path[2] === "exclude-newer";
}

function invalidMessage(kind: UvFileKind): string {
  return kind === "pyproject" ? "pyproject is not valid" : "uv is not valid";
}

function finding(path: string, line: number, message: string): Finding {
  return { path, line, message };
}
