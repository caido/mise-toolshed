import type { PinSite } from "../types.js";

export type WorkflowRun = {
  readonly line: number;
  readonly command: string;
  readonly tool: "uv" | "pnpm";
  readonly job: number;
  readonly step: number;
  readonly scriptLocked: boolean;
  readonly commandLock: boolean | undefined;
  readonly honorMiseEnv: boolean;
};

export type WorkflowScan = {
  readonly relativePath: string;
  readonly lines: readonly string[];
  readonly sites: PinSite[];
  readonly workflowEnv: Map<string, string>;
  readonly jobs: { env: Map<string, string> }[];
  readonly steps: { env: Map<string, string> }[];
  readonly runs: WorkflowRun[];
  currentJob: number;
  currentStep: number;
  jobIndent: number;
  jobsKeyIndent: number;
  expectingJob: boolean;
  stepsIndent: number;
  stepDashIndent: number;
  envTarget: "workflow" | "job" | "step" | null;
  envIndent: number;
  envContentIndent: number;
  imageIndent: number;
  readonly runAnchors: Map<string, readonly string[]>;
};
