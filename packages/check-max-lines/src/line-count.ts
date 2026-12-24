import { parseRust } from "./rust-parser.js";
import { getTestModuleRanges, type ByteRange } from "./rust-test-modules.js";

export function getCountedLineNumbers(relativePath: string, bytes: Uint8Array): readonly number[] {
  const lines = listLineNumbers(bytes);
  if (!relativePath.endsWith(".rs")) return lines;
  const source = decodeUtf8(bytes);
  if (source === undefined) return lines;
  const tree = parseRust(source);
  if (tree === undefined) return lines;
  const ranges = getTestModuleRanges(tree);
  if (ranges.length === 0) return lines;
  return countedLines(source, ranges);
}

function listLineNumbers(bytes: Uint8Array): number[] {
  if (bytes.length === 0) return [];
  const lines: number[] = [];
  let line = 1;
  for (let index = 0; index < bytes.length; index += 1) {
    if (bytes[index] !== 0x0a) continue;
    lines.push(line);
    line += 1;
  }
  if (bytes[bytes.length - 1] !== 0x0a) lines.push(line);
  return lines;
}

function decodeUtf8(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

function countedLines(source: string, ranges: readonly ByteRange[]): number[] {
  const lines: number[] = [];
  let line = 1;
  let start = 0;
  for (let index = 0; index <= source.length; index += 1) {
    const atEnd = index === source.length;
    if (!atEnd && source.charCodeAt(index) !== 0x0a) continue;
    if (start === source.length && atEnd) break;
    const contentEnd = index;
    if (!isSkippedLine(source, start, contentEnd, ranges)) lines.push(line);
    line += 1;
    start = index + 1;
    if (atEnd) break;
  }
  return lines;
}

function isSkippedLine(
  source: string,
  start: number,
  contentEnd: number,
  ranges: readonly ByteRange[],
): boolean {
  const span = contentSpan(source, start, contentEnd);
  if (span === undefined) {
    return ranges.some((range) => start >= range.start && start < range.end);
  }
  return ranges.some((range) => span.start >= range.start && span.end <= range.end);
}

function contentSpan(
  source: string,
  start: number,
  contentEnd: number,
): { readonly start: number; readonly end: number } | undefined {
  let first = start;
  while (first < contentEnd && isLineSpace(source.charCodeAt(first))) first += 1;
  if (first === contentEnd) return undefined;
  let last = contentEnd;
  while (last > first && isLineSpace(source.charCodeAt(last - 1))) last -= 1;
  return { start: first, end: last };
}

function isLineSpace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0d;
}
