export type GlobPattern = string & { readonly __brand: "GlobPattern" };

export function parseGlob(text: string | undefined): GlobPattern | undefined {
  if (text === undefined) return undefined;
  let normalized = text;
  if (normalized.startsWith("./")) normalized = normalized.slice(2);
  while (normalized.startsWith("/")) normalized = normalized.slice(1);
  if (!isGlobPattern(normalized)) return undefined;
  return normalized;
}

export function isGlobMatch(relativePath: string, pattern: GlobPattern): boolean {
  if (!pattern.includes("/")) {
    const slash = relativePath.lastIndexOf("/");
    const basename = slash === -1 ? relativePath : relativePath.slice(slash + 1);
    return isSegmentMatch(basename, pattern);
  }
  return isPathMatch(relativePath.split("/"), pattern.split("/"));
}

function isGlobPattern(text: string): text is GlobPattern {
  return text.length > 0;
}

function isPathMatch(path: readonly string[], pattern: readonly string[]): boolean {
  const columns = pattern.length + 1;
  const seen: Array<boolean | undefined> = Array.from({
    length: (path.length + 1) * columns,
  });
  let filled = 0;

  function isPathState(pathIndex: number, patternIndex: number): boolean {
    const key = pathIndex * columns + patternIndex;
    const cached = seen[key];
    if (cached !== undefined) return cached;
    filled += 1;
    if (filled > seen.length) throw new Error("glob match repeated a state");
    const result = isUncachedPathState(pathIndex, patternIndex);
    seen[key] = result;
    return result;
  }

  function isUncachedPathState(pathIndex: number, patternIndex: number): boolean {
    if (patternIndex === pattern.length) return pathIndex === path.length;
    const segment = pattern[patternIndex];
    if (segment === "**") {
      if (isPathState(pathIndex, patternIndex + 1)) return true;
      if (pathIndex === path.length) return false;
      return isPathState(pathIndex + 1, patternIndex);
    }
    if (pathIndex === path.length || segment === undefined) return false;
    const pathSegment = path[pathIndex];
    if (pathSegment === undefined || !isSegmentMatch(pathSegment, segment)) return false;
    return isPathState(pathIndex + 1, patternIndex + 1);
  }

  return isPathState(0, 0);
}

function isSegmentMatch(text: string, pattern: string): boolean {
  const columns = pattern.length + 1;
  const seen: Array<boolean | undefined> = Array.from({
    length: (text.length + 1) * columns,
  });
  let filled = 0;

  function isSegmentState(textIndex: number, patternIndex: number): boolean {
    const key = textIndex * columns + patternIndex;
    const cached = seen[key];
    if (cached !== undefined) return cached;
    filled += 1;
    if (filled > seen.length) throw new Error("glob match repeated a state");
    const result = isUncachedSegmentState(textIndex, patternIndex);
    seen[key] = result;
    return result;
  }

  function isUncachedSegmentState(textIndex: number, patternIndex: number): boolean {
    if (patternIndex === pattern.length) return textIndex === text.length;
    const current = pattern[patternIndex];
    if (current === "\\" && patternIndex + 1 < pattern.length) {
      const escaped = pattern[patternIndex + 1];
      if (text[textIndex] !== escaped) return false;
      return isSegmentState(textIndex + 1, patternIndex + 2);
    }
    if (current === "*") {
      if (isSegmentState(textIndex, patternIndex + 1)) return true;
      if (textIndex === text.length) return false;
      return isSegmentState(textIndex + 1, patternIndex);
    }
    if (current === "?") {
      if (textIndex === text.length) return false;
      return isSegmentState(textIndex + 1, patternIndex + 1);
    }
    if (text[textIndex] !== current) return false;
    return isSegmentState(textIndex + 1, patternIndex + 1);
  }

  return isSegmentState(0, 0);
}
