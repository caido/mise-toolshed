export type GlobPattern = string & { readonly __brand: "GlobPattern" };

export function parseGlob(text: string | undefined): GlobPattern | undefined {
  if (text === undefined) return undefined;
  let normalized = text;
  if (normalized.startsWith("./")) normalized = normalized.slice(2);
  if (normalized.startsWith("/")) normalized = normalized.slice(1);
  if (!isGlobPattern(normalized)) return undefined;
  return normalized;
}

export function isGlobMatch(relativePath: string, pattern: GlobPattern): boolean {
  if (!pattern.includes("/")) {
    const slash = relativePath.lastIndexOf("/");
    const basename = slash === -1 ? relativePath : relativePath.slice(slash + 1);
    return isSegmentMatch(basename, pattern);
  }
  return isPathMatch(relativePath.split("/"), pattern.split("/"), 0, 0);
}

function isGlobPattern(text: string): text is GlobPattern {
  return text.length > 0;
}

function isPathMatch(
  path: readonly string[],
  pattern: readonly string[],
  pathIndex: number,
  patternIndex: number,
): boolean {
  if (patternIndex === pattern.length) return pathIndex === path.length;
  const segment = pattern[patternIndex];
  if (segment === "**") {
    if (isPathMatch(path, pattern, pathIndex, patternIndex + 1)) return true;
    if (pathIndex === path.length) return false;
    return isPathMatch(path, pattern, pathIndex + 1, patternIndex);
  }
  if (pathIndex === path.length || segment === undefined) return false;
  const pathSegment = path[pathIndex];
  if (pathSegment === undefined || !isSegmentMatch(pathSegment, segment)) return false;
  return isPathMatch(path, pattern, pathIndex + 1, patternIndex + 1);
}

function isSegmentMatch(text: string, pattern: string): boolean {
  return isSegmentMatchFrom(text, pattern, 0, 0);
}

function isSegmentMatchFrom(
  text: string,
  pattern: string,
  textIndex: number,
  patternIndex: number,
): boolean {
  if (patternIndex === pattern.length) return textIndex === text.length;
  const current = pattern[patternIndex];
  if (current === "\\" && patternIndex + 1 < pattern.length) {
    const escaped = pattern[patternIndex + 1];
    if (text[textIndex] !== escaped) return false;
    return isSegmentMatchFrom(text, pattern, textIndex + 1, patternIndex + 2);
  }
  if (current === "*") {
    if (isSegmentMatchFrom(text, pattern, textIndex, patternIndex + 1)) return true;
    if (textIndex === text.length) return false;
    return isSegmentMatchFrom(text, pattern, textIndex + 1, patternIndex);
  }
  if (current === "?") {
    if (textIndex === text.length) return false;
    return isSegmentMatchFrom(text, pattern, textIndex + 1, patternIndex + 1);
  }
  if (text[textIndex] !== current) return false;
  return isSegmentMatchFrom(text, pattern, textIndex + 1, patternIndex + 1);
}
