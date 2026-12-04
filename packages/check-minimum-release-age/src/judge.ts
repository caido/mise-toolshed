import { parse } from "smol-toml";
import { isTomlTable, parseTomlKeys, type TomlKeys } from "../../shared/src/toml-keys.js";
import { parseYamlKey, yamlScalar } from "../../shared/src/yaml-scan.js";
import type { Finding } from "../../shared/src/types.js";
import { parseMiseAge, SEVEN_DAYS_MS } from "./duration.js";

const PNPM_MINUTES = 10080;
const PNPM_NOT_SET = "minimumReleaseAge is not set";
const PNPM_TOO_LOW = "minimumReleaseAge must be at least 10080 minutes";
const MISE_NOT_SET = "minimum_release_age is not set";
const MISE_TOO_LOW = "minimum_release_age must be at least 7d";
const MISE_INVALID = "mise is not valid";
const OVERLAY_NAME = /^config\.[A-Za-z0-9_-]+\.toml$/;

export type MiseText = { readonly path: string; readonly text: string };

type MisePlace =
  | { readonly kind: "solo" }
  | { readonly kind: "base"; readonly directory: string }
  | { readonly kind: "overlay"; readonly directory: string };

type PnpmAge =
  | { readonly kind: "missing" }
  | { readonly kind: "set"; readonly line: number; readonly minutes: number | undefined };

type MiseSetting =
  | { readonly kind: "missing" }
  | { readonly kind: "invalid" }
  | { readonly kind: "set"; readonly line: number; readonly value: string | undefined };

export function judgePnpmWorkspace(relativePath: string, text: string): readonly Finding[] {
  const age = readPnpmAge(text);
  if (age.kind === "missing") return [finding(relativePath, 1, PNPM_NOT_SET)];
  if (age.minutes === undefined || age.minutes < PNPM_MINUTES) {
    return [finding(relativePath, age.line, PNPM_TOO_LOW)];
  }
  return [];
}

export function judgeMiseFiles(files: readonly MiseText[]): readonly Finding[] {
  const covered = new Set<string>();
  const parsed = files.map((file) => {
    const place = misePlace(file.path);
    const setting = readMiseSetting(file.text);
    if (place.kind === "base" && setting.kind === "set") covered.add(place.directory);
    return { path: file.path, place, setting };
  });
  return parsed.flatMap((file) => {
    if (
      file.place.kind === "overlay" &&
      file.setting.kind === "missing" &&
      covered.has(file.place.directory)
    ) {
      return [];
    }
    return judgeMiseSetting(file.path, file.setting);
  });
}

function misePlace(relativePath: string): MisePlace {
  const parts = relativePath.split("/");
  const name = parts[parts.length - 1];
  if (name === undefined || parts[parts.length - 2] !== ".mise") return { kind: "solo" };
  const directory = parts.slice(0, -1).join("/");
  if (name === "config.toml") return { kind: "base", directory };
  if (OVERLAY_NAME.test(name)) return { kind: "overlay", directory };
  return { kind: "solo" };
}

function judgeMiseSetting(relativePath: string, setting: MiseSetting): readonly Finding[] {
  if (setting.kind === "invalid") return [finding(relativePath, 1, MISE_INVALID)];
  if (setting.kind === "missing") return [finding(relativePath, 1, MISE_NOT_SET)];
  if (setting.value === undefined) return [finding(relativePath, setting.line, MISE_TOO_LOW)];
  const age = parseMiseAge(setting.value);
  if (age.kind === "duration" && age.milliseconds >= SEVEN_DAYS_MS) return [];
  return [finding(relativePath, setting.line, MISE_TOO_LOW)];
}

function readPnpmAge(text: string): PnpmAge {
  let found: { line: number; minutes: number | undefined } | undefined;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const parsed = parseYamlKey(line);
    if (parsed === undefined || parsed.indent !== 0 || parsed.key !== "minimumReleaseAge") continue;
    found = { line: index + 1, minutes: plainMinutes(yamlScalar(parsed.value).value) };
  }
  if (found === undefined) return { kind: "missing" };
  return { kind: "set", line: found.line, minutes: found.minutes };
}

function plainMinutes(scalar: string): number | undefined {
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(scalar)) return undefined;
  const minutes = Number(scalar);
  return Number.isFinite(minutes) ? minutes : undefined;
}

function readMiseSetting(text: string): MiseSetting {
  let document: unknown;
  try {
    document = parse(text);
  } catch {
    return { kind: "invalid" };
  }
  const keys = parseTomlKeys(text);
  if (!isTomlTable(document) || keys?.kind !== "table") return { kind: "invalid" };
  const setting = getSetting(document, keys, ["settings", "minimum_release_age"]);
  if (setting === undefined) return { kind: "missing" };
  return {
    kind: "set",
    line: setting.line,
    value: typeof setting.value === "string" ? setting.value : undefined,
  };
}

function getSetting(
  value: unknown,
  spot: TomlKeys,
  parts: readonly string[],
): { line: number; value: unknown } | undefined {
  let current = value;
  let node = spot;
  for (const part of parts) {
    if (!isTomlTable(current) || node.kind !== "table" || !Object.hasOwn(current, part))
      return undefined;
    const next = node.entries.get(part);
    if (next === undefined) return undefined;
    current = current[part];
    node = next;
  }
  return { line: node.line, value: current };
}

function finding(path: string, line: number, message: string): Finding {
  return { path, line, message };
}
