import { parseDockerfile } from "./parsers/dockerfile.js";
import { parseMise } from "./parsers/mise.js";
import { parseNpmrc } from "./parsers/npmrc.js";
import { parsePackageJson } from "./parsers/package-json.js";
import { parsePyproject } from "./parsers/pyproject.js";
import { parseWorkflow } from "./parsers/workflow.js";
import type { FileKind, ParsedFile } from "./types.js";

export function parseFile(kind: FileKind, relativePath: string, text: string): ParsedFile {
  switch (kind) {
    case "package-json":
      return parsePackageJson(relativePath, text);
    case "pyproject":
      return parsePyproject(relativePath, text);
    case "mise":
      return parseMise(relativePath, text);
    case "dockerfile":
      return parseDockerfile(relativePath, text);
    case "workflow":
      return parseWorkflow(relativePath, text);
    case "npmrc":
      return { sites: [], miseUvLocked: false, npmrcFrozen: parseNpmrc(text) };
    case "skip":
      return { sites: [], miseUvLocked: false, npmrcFrozen: false };
    default: {
      const neverKind: never = kind;
      return neverKind;
    }
  }
}
