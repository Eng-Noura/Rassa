// The live status of a sketch. Only "Fully Defined" may be added as a part (owner decision 6). Pure.
export type SketchStatus = "UNDER_DEFINED" | "FULLY_DEFINED" | "OVER_DEFINED" | "INVALID";

export interface SolverReport {
  solved: boolean;
  degreesOfFreedom: number;
  /** ids of constraints / dimensions that contradict each other */
  conflicting: string[];
  /** ids that say again what is already fixed */
  redundant: string[];
}

export function sketchStatus(report: SolverReport, profileOk: boolean): SketchStatus {
  if (report.conflicting.length || report.redundant.length) return "OVER_DEFINED";
  if (!report.solved || !profileOk) return "INVALID";
  return report.degreesOfFreedom > 0 ? "UNDER_DEFINED" : "FULLY_DEFINED";
}

export const canAddPart = (status: SketchStatus) => status === "FULLY_DEFINED";
