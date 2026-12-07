declare const lineLimitBrand: unique symbol;

export type LineLimit = number & { readonly [lineLimitBrand]: "LineLimit" };

export type Argv =
  | { readonly kind: "version" }
  | { readonly kind: "scan"; readonly limit: LineLimit }
  | { readonly kind: "usage" };

const positiveInteger = /^[1-9][0-9]*$/;

export function parseArgv(argv: readonly string[]): Argv {
  const [first, second] = argv;
  if (second !== undefined || first === undefined) return { kind: "usage" };
  if (first === "--version") return { kind: "version" };
  const limit = parseLineLimit(first);
  if (limit === undefined) return { kind: "usage" };
  return { kind: "scan", limit };
}

export function parseLineLimit(text: string): LineLimit | undefined {
  if (!positiveInteger.test(text)) return undefined;
  const value = Number(text);
  if (!isLineLimit(value)) return undefined;
  return value;
}

function isLineLimit(value: number): value is LineLimit {
  return Number.isSafeInteger(value) && value > 0;
}
