export type TomlHeader = { readonly name: string; readonly array: boolean };

export function tomlHeader(line: string): TomlHeader | undefined {
  let index = 0;
  while (line[index] === " " || line[index] === "\t") index += 1;
  if (line[index] !== "[") return undefined;
  const array = line[index + 1] === "[";
  index += array ? 2 : 1;
  const nameStart = index;
  let quote: '"' | "'" | null = null;
  for (; index < line.length; index += 1) {
    const ch = line[index] ?? "";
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
    if (ch !== "]") continue;
    if (array && line[index + 1] !== "]") return undefined;
    const name = line.slice(nameStart, index).trim();
    const rest = line.slice(index + (array ? 2 : 1)).trim();
    if (rest !== "" && !rest.startsWith("#")) return undefined;
    return name === "" ? undefined : { name, array };
  }
  return undefined;
}

export function tomlAssignment(
  line: string,
): { key: string; parts: readonly string[]; value: string } | undefined {
  const parsed = parseTomlKey(line, 0);
  if (parsed === undefined) return undefined;
  let index = parsed.end;
  while (line[index] === " " || line[index] === "\t") index += 1;
  if (line[index] !== "=") return undefined;
  return {
    key: parsed.parts.join("."),
    parts: parsed.parts,
    value: line.slice(index + 1).trimStart(),
  };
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
      const escaped = parseBasicEscape(value, index);
      if (escaped === undefined) return undefined;
      text += escaped.text;
      index = escaped.last;
      continue;
    }
    text += ch ?? "";
  }
  return undefined;
}

function parseBasicEscape(
  value: string,
  slash: number,
): { readonly text: string; readonly last: number } | undefined {
  const marker = value[slash + 1];
  if (marker === undefined) return undefined;
  if (marker === "u" || marker === "U") {
    const width = marker === "u" ? 4 : 8;
    const hex = value.slice(slash + 2, slash + 2 + width);
    if (!/^[0-9A-Fa-f]+$/.test(hex) || hex.length !== width) return undefined;
    const code = Number.parseInt(hex, 16);
    if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return undefined;
    return { text: String.fromCodePoint(code), last: slash + 1 + width };
  }
  const simple = marker === "n" ? "\n" : marker === "t" ? "\t" : marker;
  return { text: simple, last: slash + 1 };
}

export function parseBasicText(text: string): string | undefined {
  let out = "";
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== "\\") {
      out += text[index] ?? "";
      continue;
    }
    const escaped = parseBasicEscape(text, index);
    if (escaped === undefined) return undefined;
    out += escaped.text;
    index = escaped.last;
  }
  return out;
}

export function tomlHeaderComponents(name: string): readonly string[] | undefined {
  const parsed = parseTomlKey(name, 0);
  if (parsed === undefined) return undefined;
  let index = parsed.end;
  while (name[index] === " " || name[index] === "\t") index += 1;
  return index === name.length ? parsed.parts : undefined;
}

export function parseTomlKey(
  text: string,
  start: number,
): { readonly parts: readonly string[]; readonly end: number } | undefined {
  const parts: string[] = [];
  let index = start;
  let expectPart = true;
  while (index < text.length) {
    while (text[index] === " " || text[index] === "\t") index += 1;
    const ch = text[index] ?? "";
    if (ch === '"' || ch === "'") {
      const span = quotedSpan(text, index);
      if (span === undefined) return undefined;
      parts.push(span.text);
      index = span.end;
      expectPart = false;
    } else if (/[A-Za-z0-9_-]/.test(ch)) {
      const match = /^[A-Za-z0-9_-]+/.exec(text.slice(index));
      const part = match?.[0];
      if (part === undefined) return undefined;
      parts.push(part);
      index += part.length;
      expectPart = false;
    } else if (expectPart) return undefined;
    else break;
    while (text[index] === " " || text[index] === "\t") index += 1;
    if (text[index] !== ".") break;
    index += 1;
    expectPart = true;
  }
  if (expectPart) return undefined;
  return { parts, end: index };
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
    const text = trimmed.slice(3, end).trim();
    return quote === '"' ? (parseBasicText(text) ?? text) : text;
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
