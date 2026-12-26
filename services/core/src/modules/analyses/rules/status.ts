import { type AnalysisStatus, analysisStatusSchema } from "@vie/contracts";

/** The only changes that are allowed. A finished analysis never changes again. */
const NEXT: Record<AnalysisStatus, readonly AnalysisStatus[]> = {
  queued: ["running", "failed", "cancelled"],
  running: ["completed", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
};

/** The statuses from which an analysis may get this status. */
export function statusesBefore(next: AnalysisStatus): AnalysisStatus[] {
  return analysisStatusSchema.options.filter((status) => NEXT[status].includes(next));
}
