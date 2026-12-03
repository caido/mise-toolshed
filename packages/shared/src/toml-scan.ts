export type TomlHeader = { readonly name: string; readonly array: boolean };

export function tomlHeader(line: string): TomlHeader | undefined {
  const array = /^\s*\[\[([^[\]]+)\]\]\s*(?:#.*)?$/.exec(line);
  if (array) return { name: array[1]?.trim() ?? "", array: true };
  const single = /^\s*\[([^[\]]+)\]\s*(?:#.*)?$/.exec(line);
  if (single) return { name: single[1]?.trim() ?? "", array: false };
  return undefined;
}

export function tomlAssignment(line: string): { key: string; value: string } | undefined {
  const quoted = /^\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*=\s*(.*)$/.exec(line);
  if (quoted) {
    const key = readTomlString(quoted[1] ?? "");
    if (key === undefined) return undefined;
    return { key, value: quoted[2] ?? "" };
  }
  const bare = /^\s*([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)\s*=\s*(.*)$/.exec(line);
  if (bare === null) return undefined;
  return { key: bare[1] ?? "", value: bare[2] ?? "" };
}

export function unquoteTomlKey(key: string): string {
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    return readTomlString(key) ?? key.slice(1, -1);
  }
  return key;
}

export function readTomlString(value: string): string | undefined {
  const span = quotedSpan(value, 0);
  if (span === undefined) return undefined;
  return span.text;
}

export function quotedSpan(
  value: string,
  start: number,
): { readonly text: string; readonly end: number } | undefined {
  const quote = value[start];
  if (quote !== '"' && quote !== "'") return undefined;
  let text = "";
  for (let index = start + 1; index < value.length; index += 1) {
    const ch = value[index];
    if (ch === quote) return { text, end: index + 1 };
    if (quote === '"' && ch === "\\") {
      const next = value[index + 1];
      if (next === undefined) return undefined;
      text += next === "n" ? "\n" : next === "t" ? "\t" : next;
      index += 1;
      continue;
    }
    text += ch ?? "";
  }
  return undefined;
}

export function tomlHeaderComponents(name: string): readonly string[] | undefined {
  const parts: string[] = [];
  let index = 0;
  while (index < name.length) {
    while (name[index] === " " || name[index] === "\t") index += 1;
    if (index >= name.length) break;
    const ch = name[index] ?? "";
    if (ch === '"' || ch === "'") {
      const span = quotedSpan(name, index);
      if (span === undefined) return undefined;
      parts.push(span.text);
      index = span.end;
    } else {
      const match = /^[A-Za-z0-9_-]+/.exec(name.slice(index));
      const part = match?.[0];
      if (part === undefined) return undefined;
      parts.push(part);
      index += part.length;
    }
    while (name[index] === " " || name[index] === "\t") index += 1;
    if (index >= name.length) break;
    if (name[index] !== ".") return undefined;
    index += 1;
    if (index >= name.length) return undefined;
  }
  return parts.length === 0 ? undefined : parts;
}

export function multilineDelimiterEnd(
  text: string,
  from: number,
  quote: '"' | "'",
): number | undefined {
  const token = quote === '"' ? '"""' : "'''";
  for (let index = from; index < text.length; index += 1) {
    if (quote === '"' && text[index] === "\\") {
      index += 1;
      continue;
    }
    if (text.startsWith(token, index)) return index;
  }
  return undefined;
}

export function scanToml(
  text: string,
  startDepth: number,
): { strings: string[]; depth: number; broken: boolean; sawTable: boolean } {
  let depth = startDepth;
  let quote: '"' | "'" | null = null;
  let current = "";
  const strings: string[] = [];
  let broken = false;
  let sawTable = false;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index] ?? "";
    if (quote) {
      if (quote === '"' && ch === "\\") {
        const next = text[index + 1];
        if (next === undefined) {
          broken = true;
          break;
        }
        current += next === "n" ? "\n" : next === "t" ? "\t" : next;
        index += 1;
        continue;
      }
      if (ch === quote) {
        if (depth > 0) strings.push(current);
        current = "";
        quote = null;
        continue;
      }
      current += ch;
      continue;
    }
    if (ch === "#") break;
    if (ch === '"' || ch === "'") {
      quote = ch;
      current = "";
      continue;
    }
    if (ch === "{") {
      sawTable = true;
      continue;
    }
    if (ch === "[") {
      depth += 1;
      continue;
    }
    if (ch === "]") {
      depth = Math.max(0, depth - 1);
    }
  }
  if (quote) broken = true;
  return { strings, depth, broken, sawTable };
}

export function openTomlMultiline(value: string): '"' | "'" | null {
  const trimmed = value.trimStart();
  if (trimmed.startsWith('"""'))
    return multilineDelimiterEnd(trimmed, 3, '"') === undefined ? '"' : null;
  if (trimmed.startsWith("'''"))
    return multilineDelimiterEnd(trimmed, 3, "'") === undefined ? "'" : null;
  return null;
}

export function tomlStringValue(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed.startsWith('"""') || trimmed.startsWith("'''")) {
    const quote = trimmed.startsWith('"""') ? '"' : "'";
    const end = multilineDelimiterEnd(trimmed, 3, quote);
    if (end === undefined) return undefined;
    return trimmed.slice(3, end).trim();
  }
  if (!trimmed.startsWith('"') && !trimmed.startsWith("'")) return undefined;
  return readTomlString(trimmed)?.trim();
}

export function braceDelta(text: string): number {
  let depth = 0;
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index] ?? "";
    if (quote) {
      if (quote === '"' && ch === "\\") {
        index += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#") break;
    if (ch === "{") depth += 1;
    if (ch === "}") depth -= 1;
  }
  return depth;
}
