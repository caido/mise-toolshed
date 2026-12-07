import { getLineCount } from "./line-count.js";
import type { LineLimit } from "./parse-argv.js";

export type LineFinding = {
  readonly path: string;
  readonly line: number;
  readonly message: string;
};

export type TrackedBody =
  | { readonly kind: "bytes"; readonly path: string; readonly bytes: Uint8Array }
  | { readonly kind: "unreadable"; readonly path: string };

export function buildFindings(
  files: readonly TrackedBody[],
  limit: LineLimit,
): readonly LineFinding[] {
  const findings: LineFinding[] = [];
  for (const file of files) {
    if (file.kind === "unreadable") {
      findings.push({ path: file.path, line: 1, message: "tracked path is unreadable" });
      continue;
    }
    const count = getLineCount(file.bytes);
    if (count > limit) {
      findings.push({
        path: file.path,
        line: limit + 1,
        message: `${count} lines exceed limit ${limit}`,
      });
    }
  }
  return findings.toSorted(compareFindings);
}

function compareFindings(left: LineFinding, right: LineFinding): number {
  if (left.path !== right.path) return left.path < right.path ? -1 : 1;
  if (left.line !== right.line) return left.line - right.line;
  if (left.message !== right.message) return left.message < right.message ? -1 : 1;
  return 0;
}
