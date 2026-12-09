import type { EnvPair, ParsedFile } from "../types.js";
import { takeKey } from "./workflow-key.js";
import type { WorkflowScan } from "./workflow-state.js";
import {
  indentOf,
  isBlockScalar,
  parseYamlKey,
  splitYamlComment,
  structuralValue,
  unquoteYaml,
  yamlScalar,
} from "./yaml.js";

export function parseWorkflow(relativePath: string, text: string): ParsedFile {
  const scan: WorkflowScan = {
    relativePath,
    lines: text.split(/\r?\n/),
    sites: [],
    workflowEnv: new Map(),
    jobs: [],
    steps: [],
    runs: [],
    currentJob: -1,
    currentStep: -1,
    jobIndent: -1,
    jobsKeyIndent: -1,
    expectingJob: false,
    stepsIndent: -1,
    stepDashIndent: -1,
    envTarget: null,
    envIndent: -1,
    envContentIndent: -1,
    imageIndent: -1,
    runAnchors: new Map(),
  };
  const lines = scan.lines;

  const activeEnv = (): Map<string, string> => {
    if (scan.envTarget === "step" && scan.currentStep >= 0)
      return scan.steps[scan.currentStep]?.env ?? scan.workflowEnv;
    if (scan.envTarget === "job" && scan.currentJob >= 0)
      return scan.jobs[scan.currentJob]?.env ?? scan.workflowEnv;
    return scan.workflowEnv;
  };

  const startJob = (): void => {
    scan.currentJob = scan.jobs.length;
    scan.jobs.push({ env: new Map() });
    scan.currentStep = -1;
    scan.stepsIndent = -1;
    scan.stepDashIndent = -1;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const indent = indentOf(line);
    if (scan.imageIndent >= 0 && indent <= scan.imageIndent) scan.imageIndent = -1;
    if (scan.envTarget !== null) {
      if (scan.envContentIndent < 0) {
        if (indent > scan.envIndent) scan.envContentIndent = indent;
        else scan.envTarget = null;
      }
      if (scan.envTarget !== null && scan.envContentIndent >= 0 && indent > scan.envContentIndent)
        continue;
      if (
        scan.envTarget !== null &&
        scan.envContentIndent >= 0 &&
        indent === scan.envContentIndent
      ) {
        const kv = parseYamlKey(line);
        if (kv && kv.value.trim() !== "" && !isBlockScalar(kv.value)) {
          activeEnv().set(kv.key, unquoteYaml(splitYamlComment(kv.value).value));
        }
        continue;
      }
      if (scan.envTarget !== null && indent <= scan.envIndent) scan.envTarget = null;
    }
    if (scan.currentStep >= 0 && scan.stepDashIndent >= 0 && indent <= scan.stepDashIndent)
      scan.currentStep = -1;
    if (scan.currentJob >= 0 && scan.jobIndent >= 0 && indent < scan.jobIndent) {
      scan.currentJob = -1;
      scan.currentStep = -1;
      scan.stepsIndent = -1;
      scan.stepDashIndent = -1;
    }
    if (scan.currentJob >= 0 && scan.jobIndent >= 0 && indent === scan.jobIndent) {
      scan.currentStep = -1;
      scan.stepsIndent = -1;
      scan.stepDashIndent = -1;
    }
    const dash = /^(\s*)-\s*(.*)$/.exec(line);
    if (dash && scan.stepsIndent >= 0 && indent >= scan.stepsIndent) {
      scan.currentStep = scan.steps.length;
      scan.steps.push({ env: new Map() });
      scan.stepDashIndent = indent;
      const rest = dash[2] ?? "";
      if (rest.trim() !== "") {
        const kv = parseYamlKey(rest);
        if (kv) {
          const cursor = { i };
          takeKey(scan, kv.key, kv.value, indent, i + 1, cursor);
          i = cursor.i;
        }
      }
      continue;
    }
    const kv = parseYamlKey(line);
    if (kv === undefined) continue;
    if (
      scan.expectingJob &&
      structuralValue(yamlScalar(kv.value).value) === "" &&
      kv.indent > scan.jobsKeyIndent
    ) {
      scan.expectingJob = false;
      scan.jobIndent = kv.indent;
      startJob();
      continue;
    }
    if (
      scan.jobIndent >= 0 &&
      kv.indent === scan.jobIndent &&
      structuralValue(yamlScalar(kv.value).value) === ""
    ) {
      startJob();
      continue;
    }
    const cursor = { i };
    takeKey(scan, kv.key, kv.value, kv.indent, i + 1, cursor);
    i = cursor.i;
  }

  for (const run of scan.runs) {
    const map = new Map(scan.workflowEnv);
    if (run.job >= 0) {
      for (const [name, value] of scan.jobs[run.job]?.env ?? []) map.set(name, value);
    }
    if (run.step >= 0) {
      for (const [name, value] of scan.steps[run.step]?.env ?? []) map.set(name, value);
    }
    const scopedEnv: EnvPair[] = [];
    for (const [name, value] of map) scopedEnv.push({ name, value });
    scan.sites.push({
      kind: "install-command",
      tool: run.tool,
      command: run.command,
      scopedEnv,
      scriptLocked: run.scriptLocked,
      commandLock: run.commandLock,
      honorMiseEnv: run.honorMiseEnv,
      path: relativePath,
      line: run.line,
    });
  }
  return { sites: scan.sites, miseUvLocked: false, npmrcFrozen: false };
}
