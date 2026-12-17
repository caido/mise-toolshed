import { parseGlob, type GlobPattern } from "./glob-pattern.js";
import type { FileSelection } from "./select-path.js";

export type LineLimit = number & { readonly __brand: "LineLimit" };

export type Argv =
  | { readonly kind: "version" }
  | { readonly kind: "scan"; readonly limit: LineLimit; readonly selection: FileSelection }
  | { readonly kind: "usage" };

const positiveInteger = /^[1-9][0-9]*$/;

export function parseArgv(argv: readonly string[]): Argv {
  const [first] = argv;
  if (argv.length === 1 && first === "--version") return { kind: "version" };

  const includes: GlobPattern[] = [];
  const excludes: GlobPattern[] = [];
  let limit: LineLimit | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--include" || token === "--exclude") {
      const value = argv[index + 1];
      const glob = value !== undefined && value.startsWith("--") ? undefined : parseGlob(value);
      if (glob === undefined) return { kind: "usage" };
      if (token === "--include") includes.push(glob);
      else excludes.push(glob);
      index += 1;
      continue;
    }
    if (token === undefined || token.startsWith("--") || limit !== undefined)
      return { kind: "usage" };
    const parsed = parseLineLimit(token);
    if (parsed === undefined) return { kind: "usage" };
    limit = parsed;
  }
  if (limit === undefined) return { kind: "usage" };
  return { kind: "scan", limit, selection: { includes, excludes } };
}

function parseLineLimit(text: string): LineLimit | undefined {
  if (!positiveInteger.test(text)) return undefined;
  const value = Number(text);
  if (!isLineLimit(value)) return undefined;
  return value;
}

function isLineLimit(value: number): value is LineLimit {
  return Number.isSafeInteger(value) && value > 0;
}
