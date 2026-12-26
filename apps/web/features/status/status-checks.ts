import { checkStatus, type StatusResult } from "./check-status";

export const REPEAT_AFTER_MS = 5_000;

export interface FinishedCheck {
  result: StatusResult;
  finishedAt: Date;
}

export interface StatusChecks {
  /** Checks at once, or waits for the check that is already running. */
  checkNow: () => Promise<void>;
  stop: () => void;
}

/**
 * Checks now, and again a few seconds after each check ends, so two checks never overlap.
 * Pauses while the tab is hidden, and checks at once when it is shown again.
 */
export function startStatusChecks(onFinished: (check: FinishedCheck) => void): StatusChecks {
  const stopped = new AbortController();
  const { signal } = stopped;
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const check = async () => {
    try {
      const result = await checkStatus(signal);
      if (!signal.aborted) onFinished({ result, finishedAt: new Date() });
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      running = null;
      if (!signal.aborted && !document.hidden)
        timer = setTimeout(checkInBackground, REPEAT_AFTER_MS);
    }
  };
  const checkNow = () => {
    clearTimeout(timer);
    running ??= check();
    return running;
  };
  const checkInBackground = () => void checkNow();
  const pauseOrCheck = () => {
    clearTimeout(timer);
    if (!document.hidden) checkInBackground();
  };

  document.addEventListener("visibilitychange", pauseOrCheck, { signal });
  window.addEventListener("online", pauseOrCheck, { signal });
  window.addEventListener("offline", pauseOrCheck, { signal });
  pauseOrCheck();

  return {
    checkNow,
    stop: () => {
      clearTimeout(timer);
      stopped.abort();
    },
  };
}
