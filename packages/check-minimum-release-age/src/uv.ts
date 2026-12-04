import { parse } from "smol-toml";
import { isTomlTable, parseTomlKeys, type TomlKeys } from "../../shared/src/toml-keys.js";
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
    document = parse(text);
  } catch {
    return [finding(relativePath, 1, invalidMessage(kind))];
  }
  const keys = parseTomlKeys(text);
  if (!isTomlTable(document) || keys?.kind !== "table") {
    return [finding(relativePath, 1, invalidMessage(kind))];
  }
  const read = collectUv(document, keys, kind);
  if (read === undefined) return [finding(relativePath, 1, invalidMessage(kind))];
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
  if (typeof value !== "string") return false;
  const age = parseUvAge(value);
  return age.kind === "duration" && age.milliseconds >= SEVEN_DAYS_MS;
}

type UvCollected = {
  required: AgeHit | undefined;
  others: AgeHit[];
  packages: number[];
};

function collectUv(value: unknown, spot: TomlKeys, kind: UvFileKind): UvCollected | undefined {
  const collected: UvCollected = { required: undefined, others: [], packages: [] };
  if (!walkUv(value, spot, [], kind, collected)) return undefined;
  return collected;
}

function walkUv(
  value: unknown,
  spot: TomlKeys,
  path: readonly string[],
  kind: UvFileKind,
  collected: UvCollected,
): boolean {
  if (Array.isArray(value)) {
    if (spot.kind !== "array" || value.length !== spot.items.length) return false;
    if (path.at(-1) !== "index") return true;
    for (let index = 0; index < value.length; index += 1) {
      const item = spot.items[index];
      if (
        item === undefined ||
        !walkUv(value[index], item, [...path, String(index)], kind, collected)
      ) {
        return false;
      }
    }
    return true;
  }
  if (!isTomlTable(value)) return true;
  if (spot.kind !== "table") return false;
  for (const key of Object.keys(value)) {
    const child = value[key];
    const childSpot = spot.entries.get(key);
    if (childSpot === undefined) return false;
    const childPath = [...path, key];
    if (key === "exclude-newer") {
      const hit = { line: childSpot.line, value: child };
      if (isRequired(kind, childPath)) collected.required = hit;
      else collected.others.push(hit);
    }
    if (key === "exclude-newer-package" && isTomlTable(child)) {
      if (childSpot.kind !== "table") return false;
      let first = Number.POSITIVE_INFINITY;
      for (const name of Object.keys(child)) {
        const line = childSpot.entries.get(name)?.line;
        if (line === undefined) return false;
        if (line < first) first = line;
      }
      if (Number.isFinite(first))
        collected.packages.push(childSpot.inline ? childSpot.line : first);
    }
    if (!walkUv(child, childSpot, childPath, kind, collected)) return false;
  }
  return true;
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
