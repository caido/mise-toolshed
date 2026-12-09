import { registerFixtures } from "../test-support/register-fixtures.mjs";

const files = JSON.parse('{"__proto__":"kept\\n"}');
const mode = JSON.parse('{"__proto__":0}');

registerFixtures(
  ["-e", "process.stdout.write(require('node:fs').readFileSync('__proto__','utf8'))"],
  [
    {
      name: "a fixture file named __proto__ is written",
      files,
      status: 0,
      stderr: "",
      stdout: "kept\n",
    },
  ],
);

registerFixtures(
  [
    "-e",
    "const mode = require('node:fs').statSync('__proto__').mode & 0o777; process.stdout.write(mode === 0 ? 'denied\\n' : 'open\\n')",
  ],
  [
    {
      name: "a fixture file named __proto__ keeps mode 0",
      files,
      mode,
      status: 0,
      stderr: "",
      stdout: "denied\n",
    },
  ],
);
