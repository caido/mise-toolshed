class TomlKeysError extends Error {}

export type TomlKeys =
  | { readonly kind: "scalar"; line: number }
  | {
      readonly kind: "table";
      readonly line: number;
      explicit: boolean;
      inline: boolean;
      readonly entries: Map<string, TomlKeys>;
    }
  | { readonly kind: "array"; readonly line: number; readonly items: TomlKeys[] };

type TableNode = {
  kind: "table";
  line: number;
  explicit: boolean;
  inline: boolean;
  entries: Map<string, TomlKeys>;
};

export function parseTomlKeys(text: string): TomlKeys | undefined {
  try {
    return new Scanner(text).parseDocument();
  } catch (error) {
    if (error instanceof TomlKeysError) return undefined;
    throw error;
  }
}

export function isTomlTable(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date)
  );
}

class Scanner {
  private index = 0;
  private line = 1;

  constructor(private readonly text: string) {}

  parseDocument(): TableNode {
    if (this.text.charCodeAt(0) === 0xfeff) this.index = 1;
    const root: TableNode = {
      kind: "table",
      line: 1,
      explicit: true,
      inline: false,
      entries: new Map(),
    };
    let current = root;
    while (this.index < this.text.length) {
      this.skipWs();
      if (this.index >= this.text.length) break;
      if (this.text[this.index] === "[") {
        current = this.parseHeader(root);
        continue;
      }
      this.parseAssignment(current);
      this.endStatement();
    }
    return root;
  }

  private parseHeader(root: TableNode): TableNode {
    const headerLine = this.line;
    this.index += 1;
    const array = this.text[this.index] === "[";
    if (array) this.index += 1;
    const parts = this.parseKeyParts();
    this.expect("]");
    if (array) this.expect("]");
    this.endStatement();
    return openHeader(root, parts, array, headerLine);
  }

  private parseAssignment(table: TableNode): void {
    const keyLine = this.line;
    const parts = this.parseKeyParts();
    this.skipSpaces();
    this.expect("=");
    const value = this.parseValue();
    if (value.kind === "scalar") value.line = keyLine;
    putKey(table, parts, value, keyLine);
  }

  private parseValue(): TomlKeys {
    this.skipWs();
    const valueLine = this.line;
    const ch = this.text[this.index];
    if (ch === '"') return this.skipBasic() ?? { kind: "scalar", line: valueLine };
    if (ch === "'") return this.skipLiteral() ?? { kind: "scalar", line: valueLine };
    if (ch === "{") return this.parseInline(valueLine);
    if (ch === "[") return this.parseArray(valueLine);
    if (ch === undefined || isStop(ch)) throw new TomlKeysError("value");
    const start = this.index;
    this.index += 1;
    while (this.index < this.text.length && !isStop(this.text[this.index] ?? "")) this.index += 1;
    const token = this.text.slice(start, this.index);
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(token) &&
      this.text[this.index] === " " &&
      isDigit(this.text[this.index + 1] ?? "")
    ) {
      this.index += 1;
      while (this.index < this.text.length && !isStop(this.text[this.index] ?? "")) this.index += 1;
    }
    return { kind: "scalar", line: valueLine };
  }

  private parseInline(valueLine: number): TableNode {
    this.index += 1;
    const table: TableNode = {
      kind: "table",
      line: valueLine,
      explicit: true,
      inline: true,
      entries: new Map(),
    };
    while (this.index < this.text.length) {
      this.skipWs();
      if (this.text[this.index] === "}") {
        this.index += 1;
        return table;
      }
      this.parseAssignment(table);
      this.skipWs();
      if (this.text[this.index] === ",") {
        this.index += 1;
        continue;
      }
      if (this.text[this.index] === "}") {
        this.index += 1;
        return table;
      }
      throw new TomlKeysError("inline");
    }
    throw new TomlKeysError("inline");
  }

  private parseArray(valueLine: number): TomlKeys {
    this.index += 1;
    const items: TomlKeys[] = [];
    while (this.index < this.text.length) {
      this.skipWs();
      if (this.text[this.index] === "]") {
        this.index += 1;
        return { kind: "array", line: valueLine, items };
      }
      items.push(this.parseValue());
      this.skipWs();
      if (this.text[this.index] === ",") {
        this.index += 1;
        continue;
      }
      if (this.text[this.index] === "]") {
        this.index += 1;
        return { kind: "array", line: valueLine, items };
      }
      throw new TomlKeysError("array");
    }
    throw new TomlKeysError("array");
  }

  private parseKeyParts(): string[] {
    const parts: string[] = [];
    while (this.index < this.text.length) {
      this.skipWs();
      parts.push(this.parseKey());
      this.skipWs();
      if (this.text[this.index] !== ".") break;
      this.index += 1;
    }
    if (parts.length === 0) throw new TomlKeysError("key");
    return parts;
  }

  private parseKey(): string {
    const ch = this.text[this.index];
    if (ch === '"') return this.readBasic();
    if (ch === "'") return this.readLiteral();
    const start = this.index;
    while (this.index < this.text.length && !isKeyStop(this.text[this.index] ?? ""))
      this.index += 1;
    if (this.index === start) throw new TomlKeysError("key");
    return this.text.slice(start, this.index);
  }

  private readBasic(): string {
    const multiline = this.text.startsWith('"""', this.index);
    this.index += multiline ? 3 : 1;
    return this.basicText(multiline, true);
  }

  private skipBasic(): TomlKeys | undefined {
    const valueLine = this.line;
    const multiline = this.text.startsWith('"""', this.index);
    this.index += multiline ? 3 : 1;
    this.basicText(multiline, false);
    return { kind: "scalar", line: valueLine };
  }

  private basicText(multiline: boolean, capture: boolean): string {
    let out = "";
    while (this.index < this.text.length) {
      if (multiline && this.text.startsWith('"""', this.index)) {
        this.index = this.getMultilineEnd('"');
        return out;
      }
      if (!multiline && this.text[this.index] === '"') {
        this.index += 1;
        return out;
      }
      if (this.text[this.index] === "\\") {
        if (multiline && this.continuedLine()) continue;
        const escaped = this.basicEscape();
        if (capture) out += escaped;
        continue;
      }
      const ch = this.text[this.index] ?? "";
      if (ch === "\n" || ch === "\r") {
        if (!multiline) throw new TomlKeysError("line");
        this.bumpNewline();
        if (capture) out += "\n";
        continue;
      }
      if (capture) out += ch;
      this.index += 1;
    }
    throw new TomlKeysError("string");
  }

  private continuedLine(): boolean {
    let look = this.index + 1;
    while (this.text[look] === " " || this.text[look] === "\t") look += 1;
    if (this.text[look] !== "\n" && this.text[look] !== "\r") return false;
    this.index = look;
    this.bumpNewline();
    while (this.text[this.index] === " " || this.text[this.index] === "\t") this.index += 1;
    return true;
  }

  private getMultilineEnd(quote: string): number {
    let index = this.index;
    if (this.text[index + 3] === quote) index += 1;
    if (this.text[index + 3] === quote) index += 1;
    return index + 3;
  }

  private basicEscape(): string {
    this.index += 1;
    const marker = this.text[this.index];
    if (marker === undefined) throw new TomlKeysError("escape");
    this.index += 1;
    if (marker === "x" || marker === "u" || marker === "U") {
      const size = marker === "x" ? 2 : marker === "u" ? 4 : 8;
      const hex = this.text.slice(this.index, this.index + size);
      if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== size) throw new TomlKeysError("hex");
      this.index += size;
      const code = Number.parseInt(hex, 16);
      if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) throw new TomlKeysError("hex");
      return String.fromCodePoint(code);
    }
    const simple: Record<string, string> = {
      b: "\b",
      t: "\t",
      n: "\n",
      f: "\f",
      r: "\r",
      e: "\u001b",
      '"': '"',
      "\\": "\\",
    };
    const value = simple[marker];
    if (value === undefined) throw new TomlKeysError("escape");
    return value;
  }

  private readLiteral(): string {
    const multiline = this.text.startsWith("'''", this.index);
    this.index += multiline ? 3 : 1;
    return this.literalText(multiline, true);
  }

  private skipLiteral(): TomlKeys | undefined {
    const valueLine = this.line;
    const multiline = this.text.startsWith("'''", this.index);
    this.index += multiline ? 3 : 1;
    this.literalText(multiline, false);
    return { kind: "scalar", line: valueLine };
  }

  private literalText(multiline: boolean, capture: boolean): string {
    const closer = multiline ? "'''" : "'";
    let out = "";
    while (this.index < this.text.length) {
      if (multiline && this.text.startsWith(closer, this.index)) {
        this.index = this.getMultilineEnd("'");
        return out;
      }
      if (!multiline && this.text[this.index] === "'") {
        this.index += 1;
        return out;
      }
      const ch = this.text[this.index] ?? "";
      if (ch === "\n" || ch === "\r") {
        if (!multiline) throw new TomlKeysError("line");
        this.bumpNewline();
        if (capture) out += "\n";
        continue;
      }
      if (capture) out += ch;
      this.index += 1;
    }
    throw new TomlKeysError("string");
  }

  private endStatement(): void {
    while (this.text[this.index] === " " || this.text[this.index] === "\t") this.index += 1;
    if (this.text[this.index] === "#") {
      while (
        this.index < this.text.length &&
        this.text[this.index] !== "\n" &&
        this.text[this.index] !== "\r"
      ) {
        this.index += 1;
      }
    }
    if (
      this.index >= this.text.length ||
      this.text[this.index] === "\n" ||
      this.text[this.index] === "\r"
    ) {
      return;
    }
    throw new TomlKeysError("end");
  }

  private skipWs(): void {
    while (this.index < this.text.length) {
      const ch = this.text[this.index];
      if (ch === " " || ch === "\t") {
        this.index += 1;
        continue;
      }
      if (ch === "\n" || ch === "\r") {
        this.bumpNewline();
        continue;
      }
      if (ch === "#") {
        while (
          this.index < this.text.length &&
          this.text[this.index] !== "\n" &&
          this.text[this.index] !== "\r"
        ) {
          this.index += 1;
        }
        continue;
      }
      return;
    }
  }

  private skipSpaces(): void {
    while (this.text[this.index] === " " || this.text[this.index] === "\t") this.index += 1;
  }

  private expect(ch: string): void {
    if (this.text[this.index] !== ch) throw new TomlKeysError(ch);
    this.index += 1;
  }

  private bumpNewline(): void {
    if (this.text[this.index] === "\r") this.index += 1;
    if (this.text[this.index] === "\n") this.index += 1;
    this.line += 1;
  }
}

function openHeader(
  root: TableNode,
  parts: readonly string[],
  array: boolean,
  line: number,
): TableNode {
  let parent = root;
  for (let index = 0; index < parts.length - 1; index += 1) {
    const name = parts[index] ?? "";
    const existing = parent.entries.get(name);
    if (existing?.kind === "array") {
      const last = existing.items.at(-1);
      if (last?.kind !== "table") throw new TomlKeysError("array");
      parent = last;
      continue;
    }
    parent = openTable(parent, name, line, false);
  }
  const last = parts.at(-1) ?? "";
  if (array) return openArray(parent, last, line);
  return openTable(parent, last, line, true);
}

function openTable(parent: TableNode, name: string, line: number, explicit: boolean): TableNode {
  const existing = parent.entries.get(name);
  if (existing === undefined) {
    const created: TableNode = { kind: "table", line, explicit, inline: false, entries: new Map() };
    parent.entries.set(name, created);
    return created;
  }
  if (existing.kind !== "table") throw new TomlKeysError("table");
  if (explicit && existing.explicit) throw new TomlKeysError("table");
  if (explicit) existing.explicit = true;
  return existing;
}

function openArray(parent: TableNode, name: string, line: number): TableNode {
  let existing = parent.entries.get(name);
  if (existing === undefined) {
    existing = { kind: "array", line, items: [] };
    parent.entries.set(name, existing);
  }
  if (existing.kind !== "array") throw new TomlKeysError("array");
  const table: TableNode = {
    kind: "table",
    line,
    explicit: true,
    inline: false,
    entries: new Map(),
  };
  existing.items.push(table);
  return table;
}

function putKey(table: TableNode, parts: readonly string[], value: TomlKeys, line: number): void {
  let parent = table;
  for (let index = 0; index < parts.length - 1; index += 1) {
    parent = childTable(parent, parts[index] ?? "", line);
  }
  const last = parts.at(-1) ?? "";
  if (parent.entries.has(last)) throw new TomlKeysError("duplicate");
  parent.entries.set(last, value);
}

function childTable(parent: TableNode, name: string, line: number): TableNode {
  const existing = parent.entries.get(name);
  if (existing === undefined) {
    const created: TableNode = {
      kind: "table",
      line,
      explicit: false,
      inline: false,
      entries: new Map(),
    };
    parent.entries.set(name, created);
    return created;
  }
  if (existing.kind === "table") return existing;
  if (existing.kind === "array") {
    const last = existing.items.at(-1);
    if (last?.kind === "table") return last;
  }
  throw new TomlKeysError("table");
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isStop(ch: string): boolean {
  return (
    ch === " " ||
    ch === "\t" ||
    ch === "\n" ||
    ch === "\r" ||
    ch === "#" ||
    ch === "," ||
    ch === "]" ||
    ch === "}"
  );
}

function isKeyStop(ch: string): boolean {
  return (
    isStop(ch) || ch === "." || ch === "=" || ch === "[" || ch === "{" || ch === "'" || ch === '"'
  );
}
