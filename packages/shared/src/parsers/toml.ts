import { parse } from "smol-toml";

export function parseToml(text: string): unknown {
  return parse(text);
}

export function isTomlTable(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date)
  );
}

export function getTomlKeyLine(text: string, key: string, header?: string): number {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const lines = source.split(/\r?\n/);
  const headerAt = header === undefined ? undefined : findHeader(lines, header);
  if (headerAt !== undefined) {
    const inSection = findKey(lines, key, headerAt + 1, nextHeader(lines, headerAt + 1));
    if (inSection !== undefined) return inSection;
  }
  const anywhere = findKey(lines, key, 0, lines.length);
  if (anywhere !== undefined) return anywhere;
  if (headerAt !== undefined) return headerAt + 1;
  return 1;
}

function findHeader(lines: readonly string[], header: string): number | undefined {
  for (let index = 0; index < lines.length; index += 1) {
    if (isHeader(lines[index] ?? "", header)) return index;
  }
  return undefined;
}

function nextHeader(lines: readonly string[], from: number): number {
  for (let index = from; index < lines.length; index += 1) {
    if ((lines[index] ?? "").trimStart().startsWith("[")) return index;
  }
  return lines.length;
}

function findKey(
  lines: readonly string[],
  key: string,
  from: number,
  until: number,
): number | undefined {
  for (let index = from; index < until; index += 1) {
    if (isKeyLine(lines[index] ?? "", key)) return index + 1;
  }
  return undefined;
}

function isHeader(line: string, header: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith(header)) return false;
  const rest = trimmed.slice(header.length);
  return rest === "" || /^[ \t]*(#|$)/.test(rest);
}

function isKeyLine(line: string, key: string): boolean {
  const trimmed = line.trimStart();
  for (const quoted of [`"${key}"`, `'${key}'`]) {
    if (!trimmed.startsWith(quoted)) continue;
    return /^[ \t]*=/.test(trimmed.slice(quoted.length));
  }
  if (!trimmed.startsWith(key)) return false;
  return /^[ \t]*=/.test(trimmed.slice(key.length));
}
