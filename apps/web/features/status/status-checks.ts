import { checkStatus, type StatusResult } from "./check-status";

export interface FinishedCheck {
  result: StatusResult;
  finishedAt: Date;
}

export interface StatusChecks {
  /** Checks at once, or waits for the check that is already running. */
  checkNow: () => Promise<void>;
  stop: () => void;
}

/** Checks once now, and after that only when a person asks. Two checks never overlap. */
export function startStatusChecks(onFinished: (check: FinishedCheck) => void): StatusChecks {
  const stopped = new AbortController();
  const { signal } = stopped;
  let running: Promise<void> | null = null;

  const check = async () => {
    try {
      const result = await checkStatus(signal);
      if (!signal.aborted) onFinished({ result, finishedAt: new Date() });
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      running = null;
    }
  };
  const checkNow = () => (running ??= check());
  void checkNow();

  return {
    checkNow,
    stop: () => {
      stopped.abort();
    },
  };
}
