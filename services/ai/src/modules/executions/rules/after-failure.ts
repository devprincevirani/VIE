import type { ModelErrorType } from "@vie/contracts";

/** Tries for problems that may pass, with a wait that doubles each time. Together about 2 minutes. */
export const MAX_ATTEMPTS = 8;
export const FIRST_WAIT_MS = 1_000;

/** When the provider does not say how long to wait. */
const RATE_LIMIT_WAIT_MS = 5_000;

export interface Failure {
  type: ModelErrorType;
  /** What the provider asked for. */
  retryAfterMs: number | null;
  /** Starts at 1. */
  attempt: number;
  /** Unusable answers to this step before this one. */
  earlierInvalidAnswers: number;
  /** How long the provider has already refused this step because of its limit. */
  rateLimitedMs: number;
  /** What is left of the time for one call. */
  msLeft: number;
}

/** "wait" stops the whole queue for that time, because the limit counts for every step. */
export type NextStep = { do: "give_up" } | { do: "retry" } | { do: "wait"; ms: number };

/** Decides what happens after a failed attempt. */
export function afterFailure(failure: Failure): NextStep {
  const { type, retryAfterMs, attempt, earlierInvalidAnswers, rateLimitedMs, msLeft } = failure;
  switch (type) {
    case "rate_limited": {
      // At least a second, so a provider that says 0 is not asked again without a pause.
      const ms = Math.max(retryAfterMs ?? RATE_LIMIT_WAIT_MS, 1_000);
      return rateLimitedMs + ms < msLeft ? { do: "wait", ms } : { do: "give_up" };
    }
    case "invalid_output":
      return retry(earlierInvalidAnswers === 0);
    case "timeout":
    case "provider_unavailable":
    case "image_unavailable":
      return retry(true);
    default:
      return { do: "give_up" };
  }

  function retry(allowed: boolean): NextStep {
    const wait = FIRST_WAIT_MS * 2 ** (attempt - 1);
    return allowed && attempt < MAX_ATTEMPTS && wait < msLeft ? { do: "retry" } : { do: "give_up" };
  }
}
