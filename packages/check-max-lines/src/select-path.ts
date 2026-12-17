import { isGlobMatch, type GlobPattern } from "./glob-pattern.js";
import { isSkippedPath } from "./skip-path.js";

export type FileSelection = {
  readonly includes: readonly GlobPattern[];
  readonly excludes: readonly GlobPattern[];
};

export function isSelectedPath(relativePath: string, selection: FileSelection): boolean {
  if (selection.excludes.some((pattern) => isGlobMatch(relativePath, pattern))) return false;
  if (selection.includes.length === 0) return !isSkippedPath(relativePath);
  return selection.includes.some((pattern) => isGlobMatch(relativePath, pattern));
}
