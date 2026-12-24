import { TOOL_NAME, TOOL_VERSION } from "#tool-version";
import { parseArgv } from "./parse-argv.js";
import { getTrackedFindings } from "./tracked-files.js";

const argv = parseArgv(process.argv.slice(2));
switch (argv.kind) {
  case "version":
    process.stdout.write(`${TOOL_VERSION}\n`);
    process.exitCode = 0;
    break;
  case "usage":
    process.stderr.write(
      `usage: ${TOOL_NAME} <limit> [--include <glob>]... [--exclude <glob>]... | ${TOOL_NAME} --version\n`,
    );
    process.exitCode = 1;
    break;
  case "scan": {
    const result = await getTrackedFindings({
      cwd: process.cwd(),
      limit: argv.limit,
      selection: argv.selection,
    });
    if (result.kind === "error") {
      process.stderr.write(`${TOOL_NAME}: ${result.message}\n`);
      process.exitCode = 1;
      break;
    }
    for (const found of result.findings) {
      process.stdout.write(`${found.path}:${found.line}: ${found.message}\n`);
    }
    process.exitCode = result.findings.length === 0 ? 0 : 1;
    break;
  }
  default: {
    const unreachable: never = argv;
    process.exitCode = unreachable;
  }
}
