import {
  dependencyNameSchema,
  problemSchema,
  statusResponseSchema,
  type StatusResponse,
} from "@vie/contracts";
import { getJson, TimeLimitError } from "../../lib/get-json";

export const TIME_LIMIT_MS = 5_000;

export type StatusResult =
  | { outcome: "answered"; status: StatusResponse; coreLatencyMs: number }
  /** The web app answered, but could not reach Core. */
  | { outcome: "core-stopped" }
  /** No answer within the time limit. */
  | { outcome: "core-silent" }
  /** Something answered, but not with a status this page can trust. */
  | { outcome: "core-invalid"; requestId: string | null }
  /** Nothing answered at this page's own address. */
  | { outcome: "web-app-stopped" }
  | { outcome: "offline" };

/** Asks Core for the state of VIE. Only rejects when the signal cancels it. */
export async function checkStatus(signal: AbortSignal): Promise<StatusResult> {
  const startedAt = performance.now();
  try {
    const answer = await getJson("/api/v1/status", { timeLimitMs: TIME_LIMIT_MS, signal });
    const coreLatencyMs = performance.now() - startedAt;

    const status = statusResponseSchema.safeParse(answer.body);
    if (answer.ok && status.success && isConsistent(status.data)) {
      return { outcome: "answered", status: status.data, coreLatencyMs };
    }
    const problem = problemSchema.safeParse(answer.body);
    if (problem.success) return { outcome: "core-invalid", requestId: problem.data.request_id };
    return answer.ok ? { outcome: "core-invalid", requestId: null } : { outcome: "core-stopped" };
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof TimeLimitError) return { outcome: "core-silent" };
    // Only used to explain a failure. VIE on this computer still answers without a network.
    return { outcome: navigator.onLine ? "web-app-stopped" : "offline" };
  }
}

/** Every dependency is reported once, and the summary matches the reports. */
function isConsistent({ status, checks }: StatusResponse): boolean {
  const names = new Set(checks.map((check) => check.name));
  const complete =
    checks.length === names.size && dependencyNameSchema.options.every((name) => names.has(name));
  const allWorking = checks.every((check) => check.status === "working");
  return complete && allWorking === (status === "working");
}
