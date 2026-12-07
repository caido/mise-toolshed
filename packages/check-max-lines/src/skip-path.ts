const GENERATED_DIRECTORIES = new Set(["generated", "__generated__", "dist"]);
const LOCKFILE_NAMES = new Set(["go.sum", "npm-shrinkwrap.json", "package.resolved"]);

export function isSkippedPath(relativePath: string): boolean {
  const base = relativePath.slice(relativePath.lastIndexOf("/") + 1);
  return (
    isLockfile(base) ||
    isGeneratedPath(relativePath) ||
    isTestFile(base) ||
    isSnapshotPath(relativePath)
  );
}

function isLockfile(basename: string): boolean {
  const lower = basename.toLowerCase();
  if (lower.endsWith(".lock") || lower.endsWith(".lockb") || lower.endsWith(".lockfile"))
    return true;
  if (/[._-]lock\.(?:json|yaml|yml|toml)$/.test(lower)) return true;
  return LOCKFILE_NAMES.has(lower);
}

function isGeneratedPath(relativePath: string): boolean {
  const parts = relativePath.split("/");
  const base = (parts[parts.length - 1] ?? "").toLowerCase();
  if (parts.slice(0, -1).some((part) => GENERATED_DIRECTORIES.has(part))) return true;
  if (base.includes(".generated.")) return true;
  if (/\.gen\.(?:ts|tsx|js|mjs|cjs)$/.test(base)) return true;
  if (base.endsWith(".min.js") || base.endsWith(".min.css")) return true;
  return base.endsWith(".pb.go") || base.endsWith(".pb.ts") || base.endsWith("_pb2.py");
}

function isTestFile(basename: string): boolean {
  return /\.(?:test|spec)\.[^.]+$/i.test(basename);
}

function isSnapshotPath(relativePath: string): boolean {
  const parts = relativePath.split("/");
  const base = parts[parts.length - 1] ?? "";
  if (base.toLowerCase().endsWith(".snap")) return true;
  return parts.slice(0, -1).some((part) => part === "__snapshots__" || part.endsWith("-snapshots"));
}
