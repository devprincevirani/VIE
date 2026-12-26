import { useEffect, useRef, useState } from "react";
import { type FinishedCheck, startStatusChecks, type StatusChecks } from "./status-checks";

/** A check can take a few milliseconds. The button shows it for this long, so people notice. */
const SHOW_CHECKING_MS = 400;

export function useStatusChecks() {
  const checks = useRef<StatusChecks>(null);
  const [last, setLast] = useState<FinishedCheck | null>(null);
  const [askedToCheck, setAskedToCheck] = useState(false);

  useEffect(() => {
    checks.current = startStatusChecks(setLast);
    return () => {
      checks.current?.stop();
    };
  }, []);

  const checkNow = async () => {
    if (askedToCheck) return;
    setAskedToCheck(true);
    await Promise.all([
      checks.current?.checkNow(),
      new Promise((resolve) => setTimeout(resolve, SHOW_CHECKING_MS)),
    ]);
    setAskedToCheck(false);
  };

  return { last, askedToCheck, checkNow };
}
