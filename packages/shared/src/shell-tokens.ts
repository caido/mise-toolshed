export function shellTokens(segment: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  const push = (): void => {
    if (current.length === 0) return;
    tokens.push(current);
    current = "";
  };
  for (let index = 0; index < segment.length; index += 1) {
    const ch = segment[index] ?? "";
    if (quote) {
      if (ch === "\\" && quote === '"') {
        const next = segment[index + 1];
        if (next !== undefined) {
          current += next;
          index += 1;
        }
        continue;
      }
      if (ch === quote) {
        quote = null;
        continue;
      }
      current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "\\") {
      const next = segment[index + 1];
      if (next !== undefined) {
        current += next;
        index += 1;
      }
      continue;
    }
    if (
      ch === " " ||
      ch === "\t" ||
      ch === "(" ||
      ch === ")" ||
      ch === "{" ||
      ch === "}" ||
      ch === "`"
    ) {
      push();
      continue;
    }
    current += ch;
  }
  push();
  return tokens;
}
