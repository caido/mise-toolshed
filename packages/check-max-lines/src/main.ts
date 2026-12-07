import { TOOL_NAME, TOOL_VERSION } from "#tool-version";
import { parseArgv, type Argv } from "./parse-argv.js";
import { getTrackedFindings, type TrackedFindings } from "./tracked-files.js";

process.exitCode = exitCode(parseArgv(process.argv.slice(2)));

function exitCode(argv: Argv): number {
  switch (argv.kind) {
    case "version":
      process.stdout.write(`${TOOL_VERSION}\n`);
      return 0;
    case "usage":
      process.stderr.write(`usage: ${TOOL_NAME} <limit> | ${TOOL_NAME} --version\n`);
      return 1;
    case "scan":
      return report(getTrackedFindings(process.cwd(), argv.limit));
    default: {
      const unreachable: never = argv;
      return unreachable;
    }
  }
}

function report(result: TrackedFindings): number {
  if (result.kind === "error") {
    process.stderr.write(`${TOOL_NAME}: ${result.message}\n`);
    return 1;
  }
  for (const found of result.findings) {
    process.stdout.write(`${found.path}:${found.line}: ${found.message}\n`);
  }
  return result.findings.length === 0 ? 0 : 1;
}
