import { installSites } from "../shell-commands.js";
import type { ImageSite } from "../types.js";
import type { WorkflowScan } from "./workflow-state.js";
import {
  foldBlock,
  isBlockScalar,
  joinContinuations,
  readBlock,
  runHeader,
  structuralValue,
  unquoteYaml,
  yamlScalar,
} from "./yaml.js";

function takeCommand(scan: WorkflowScan, command: string, line: number): void {
  for (const site of installSites(scan.relativePath, line, command, [], false)) {
    scan.runs.push({
      line: site.line,
      command: site.command,
      tool: site.tool,
      job: scan.currentJob,
      step: scan.currentStep,
      scriptLocked: site.scriptLocked,
      commandLock: site.commandLock,
      honorMiseEnv: site.honorMiseEnv,
    });
  }
}

function pushImage(
  scan: WorkflowScan,
  reference: string,
  lineNo: number,
  origin: ImageSite["origin"],
): void {
  scan.sites.push({
    kind: "image",
    origin,
    reference,
    priorStageNames: [],
    path: scan.relativePath,
    line: lineNo,
  });
}

export function takeKey(
  scan: WorkflowScan,
  key: string,
  value: string,
  indent: number,
  lineNo: number,
  cursor: { i: number },
): void {
  const scalar = yamlScalar(value);
  const opened = structuralValue(scalar.value);
  if (key === "jobs" && opened === "" && scan.currentJob < 0 && scan.currentStep < 0) {
    scan.expectingJob = true;
    scan.jobsKeyIndent = indent;
    return;
  }
  if (key === "steps" && opened === "" && scan.currentJob >= 0) {
    scan.stepsIndent = indent;
    return;
  }
  if (key === "env" && opened === "" && !(scan.imageIndent >= 0 && indent > scan.imageIndent)) {
    scan.envTarget = scan.currentStep >= 0 ? "step" : scan.currentJob >= 0 ? "job" : "workflow";
    scan.envIndent = indent;
    scan.envContentIndent = -1;
    return;
  }
  if (key === "uses") {
    const uses = unquoteYaml(scalar.value);
    if (uses.startsWith("docker://")) {
      pushImage(scan, uses, lineNo, "docker-uses");
      return;
    }
    scan.sites.push({
      kind: "action",
      uses,
      comment: scalar.comment,
      path: scan.relativePath,
      line: lineNo,
    });
    return;
  }
  if ((key === "container" || key === "services") && scan.currentJob >= 0 && scan.currentStep < 0) {
    if (key === "container" && isBlockScalar(value)) {
      const physical = readBlock(scan.lines, cursor, indent);
      const reference = (physical[0]?.text ?? "").trim();
      if (reference !== "") pushImage(scan, reference, physical[0]?.line ?? lineNo, "workflow");
      return;
    }
    if (key === "container" && opened !== "" && !isBlockScalar(value)) {
      pushImage(scan, unquoteYaml(opened), lineNo, "workflow");
      return;
    }
    if (opened === "") scan.imageIndent = indent;
    return;
  }
  if (key === "image" && scan.imageIndent >= 0 && indent > scan.imageIndent) {
    pushImage(scan, unquoteYaml(scalar.value), lineNo, "workflow");
    return;
  }
  if (key !== "run") return;
  const header = runHeader(scalar.value);
  if (header.alias !== undefined) {
    const aliased = scan.runAnchors.get(header.alias);
    if (aliased === undefined) {
      scan.sites.push({
        kind: "unreadable",
        format: "workflow",
        path: scan.relativePath,
        line: lineNo,
      });
      return;
    }
    for (const script of aliased) takeCommand(scan, script, lineNo);
    return;
  }
  if (header.block !== undefined) {
    const folded = header.block.startsWith(">");
    const physical = readBlock(scan.lines, cursor, indent, true);
    if (folded) {
      const script = foldBlock(physical);
      if (header.anchor !== undefined)
        scan.runAnchors.set(header.anchor, script.text === "" ? [] : [script.text]);
      if (script.text !== "") takeCommand(scan, script.text, script.line);
      return;
    }
    const scripts = joinContinuations(physical);
    if (header.anchor !== undefined)
      scan.runAnchors.set(
        header.anchor,
        scripts.map((script) => script.text),
      );
    for (const script of scripts) takeCommand(scan, script.text, script.line);
    return;
  }
  const plain = unquoteYaml(header.plain);
  if (header.anchor !== undefined) scan.runAnchors.set(header.anchor, [plain]);
  takeCommand(scan, plain, lineNo);
}
