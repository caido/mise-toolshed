import { getCountedLineNumbers } from "./line-count.js";
import type { LineLimit } from "./parse-argv.js";

export type LineFinding = {
  readonly path: string;
  readonly line: number;
  readonly message: string;
};

export type TrackedBody =
  | { readonly kind: "bytes"; readonly path: string; readonly bytes: Uint8Array }
  | { readonly kind: "unreadable"; readonly path: string };

export function buildFileFindings(file: TrackedBody, limit: LineLimit): readonly LineFinding[] {
  switch (file.kind) {
    case "unreadable":
      return [{ path: file.path, line: 1, message: "tracked path is unreadable" }];
    case "bytes": {
      const lines = getCountedLineNumbers({ relativePath: file.path, bytes: file.bytes });
      const count = lines.length;
      if (count <= limit) return [];
      const line = lines[limit];
      if (line === undefined) return [];
      return [
        {
          path: file.path,
          line,
          message: `${count} lines exceed limit ${limit}`,
        },
      ];
    }
    default: {
      const unreachable: never = file;
      return unreachable;
    }
  }
}

export function toSortedFindings(findings: readonly LineFinding[]): readonly LineFinding[] {
  return findings.toSorted(compareFindings);
}

function compareFindings(left: LineFinding, right: LineFinding): number {
  if (left.path !== right.path) return left.path < right.path ? -1 : 1;
  if (left.line !== right.line) return left.line - right.line;
  if (left.message !== right.message) return left.message < right.message ? -1 : 1;
  return 0;
}
