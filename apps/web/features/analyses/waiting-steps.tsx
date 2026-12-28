import type { Analysis } from "@vie/contracts";
import { useEffect, useState } from "react";
import { Card } from "../../ui/card";
import { Icon } from "../../ui/icon";
import { formatSeconds, secondsBetween } from "./describe-analysis";

/** Only steps that VIE really knows about. */
export function WaitingSteps({
  analysis,
  isPhotoReady,
}: {
  analysis: Analysis;
  isPhotoReady: boolean;
}) {
  const steps = [
    { name: isPhotoReady ? "Photo ready" : "Preparing the photo", isDone: isPhotoReady },
    { name: `Answer from ${analysis.ai_name}`, isDone: false },
    { name: "Result", isDone: false },
  ];
  const current = steps.findIndex(({ isDone }) => !isDone);
  return (
    <Card className="p-5 lg:self-start">
      <ol role="list">
        {steps.map(({ name, isDone }, index) => (
          <li
            key={name}
            aria-current={index === current ? "step" : undefined}
            className="flex min-h-14 items-center gap-3 text-ink-soft aria-[current=step]:font-semibold aria-[current=step]:text-ink"
          >
            <Mark state={isDone ? "done" : index === current ? "now" : "later"} />
            <span className="wrap-anywhere">
              {name}
              {isDone && <span className="sr-only">, done</span>}
            </span>
          </li>
        ))}
      </ol>
      <RunningTime since={analysis.created_at} />
    </Card>
  );
}

const MARKS = {
  done: "border-ok bg-ok text-card",
  now: "animate-spin border-signal border-r-transparent",
  later: "border-edge",
};

function Mark({ state }: { state: keyof typeof MARKS }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-7 shrink-0 place-items-center rounded-full border-2 ${MARKS[state]}`}
    >
      {state === "done" && <Icon name="check" className="size-4" />}
    </span>
  );
}

function RunningTime({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1_000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return (
    <p className="mt-2 border-t border-line pt-4 font-semibold tabular-nums">
      Time since you started: {formatSeconds(secondsBetween(since, now))}
    </p>
  );
}
