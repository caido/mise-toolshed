import { parseRust } from "./rust-parser.js";
import { getTestModuleRanges, type IndexRange } from "./rust-test-modules.js";

export function getCountedLineNumbers(input: {
  readonly relativePath: string;
  readonly bytes: Uint8Array;
}): readonly number[] {
  if (!input.relativePath.endsWith(".rs"))
    return getLineNumbers({ bytes: input.bytes, ranges: [] });
  const source = parseUtf8(input.bytes);
  if (source === undefined) return getLineNumbers({ bytes: input.bytes, ranges: [] });
  const tree = parseRust(source);
  if (tree === undefined) return getLineNumbers({ bytes: input.bytes, ranges: [] });
  return getLineNumbers({
    bytes: input.bytes,
    ranges: toByteRanges(source, getTestModuleRanges(tree)),
  });
}

function toByteRanges(source: string, ranges: readonly IndexRange[]): IndexRange[] {
  return ranges.map((range) => ({
    start: Buffer.byteLength(source.slice(0, range.start), "utf8"),
    end: Buffer.byteLength(source.slice(0, range.end), "utf8"),
  }));
}

function parseUtf8(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

function getLineNumbers(input: {
  readonly bytes: Uint8Array;
  readonly ranges: readonly IndexRange[];
}): number[] {
  if (input.bytes.length === 0) return [];
  const lines: number[] = [];
  let line = 1;
  let start = 0;
  for (let index = 0; index <= input.bytes.length; index += 1) {
    const atEnd = index === input.bytes.length;
    if (!atEnd && input.bytes[index] !== 0x0a) continue;
    if (start === input.bytes.length && atEnd) break;
    if (
      !isSkippedLine({
        bytes: input.bytes,
        start,
        contentEnd: index,
        ranges: input.ranges,
      })
    ) {
      lines.push(line);
    }
    line += 1;
    start = index + 1;
    if (atEnd) break;
  }
  return lines;
}

function isSkippedLine(input: {
  readonly bytes: Uint8Array;
  readonly start: number;
  readonly contentEnd: number;
  readonly ranges: readonly IndexRange[];
}): boolean {
  const span = getContentSpan({
    bytes: input.bytes,
    start: input.start,
    contentEnd: input.contentEnd,
  });
  if (span === undefined) {
    return input.ranges.some((range) => input.start >= range.start && input.start < range.end);
  }
  for (let index = span.start; index < span.end; index += 1) {
    if (isLineSpace(input.bytes[index])) continue;
    if (!input.ranges.some((range) => index >= range.start && index < range.end)) return false;
  }
  return input.ranges.length > 0;
}

function getContentSpan(input: {
  readonly bytes: Uint8Array;
  readonly start: number;
  readonly contentEnd: number;
}): { readonly start: number; readonly end: number } | undefined {
  let first = input.start;
  while (first < input.contentEnd && isLineSpace(input.bytes[first])) first += 1;
  if (first === input.contentEnd) return undefined;
  let last = input.contentEnd;
  while (last > first && isLineSpace(input.bytes[last - 1])) last -= 1;
  return { start: first, end: last };
}

function isLineSpace(byte: number | undefined): boolean {
  return byte === 0x20 || byte === 0x09 || byte === 0x0d;
}
