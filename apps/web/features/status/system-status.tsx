"use client";

import {
  describeLatency,
  describeStatus,
  type Part,
  type StatusView,
  type Step,
  type Tone,
} from "./describe-status";
import { StateLabel } from "./state-label";
import { REPEAT_AFTER_MS } from "./status-checks";
import { useStatusChecks } from "./use-status-checks";

const BANDS: Record<Tone, string> = {
  ok: "bg-ok-band text-ok-ink",
  warn: "bg-warn-band text-warn-ink",
  bad: "bg-bad-band text-bad-ink",
  idle: "bg-idle-band text-idle-ink",
};

const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" });

export function SystemStatus() {
  const { last, askedToCheck, checkNow } = useStatusChecks();
  const view = describeStatus(last?.result ?? null);

  return (
    <main>
      <Verdict view={view} />

      <section aria-labelledby="parts" className="mx-auto max-w-page px-5 py-10 sm:px-8 sm:py-14">
        <div className="flex flex-wrap items-center gap-4 pb-6">
          <div className="flex-1 basis-44">
            <h2 id="parts" className="text-title font-bold">
              What was checked
            </h2>
            <p
              id="last-check"
              className="flex flex-wrap gap-x-4 pt-1 text-small text-ink-soft tabular-nums"
            >
              {last ? (
                <span>
                  Last checked{" "}
                  <time dateTime={last.finishedAt.toISOString()}>
                    {clock.format(last.finishedAt)}
                  </time>
                </span>
              ) : (
                <span>First check is running</span>
              )}
              <span>Repeats every {REPEAT_AFTER_MS / 1000} seconds</span>
            </p>
          </div>
          <button
            type="button"
            aria-describedby="last-check"
            aria-disabled={askedToCheck}
            onClick={() => void checkNow()}
            className="min-h-11 min-w-30 cursor-pointer rounded-control border border-transparent bg-ink px-4 font-semibold text-ground transition-[background-color,translate] duration-150 hover:bg-ink-soft active:translate-y-px aria-disabled:cursor-default aria-disabled:bg-ink-soft"
          >
            {askedToCheck ? "Checking…" : "Check now"}
          </button>
        </div>

        <ul role="list" className="border-t border-line">
          {view.parts.map((part) => (
            <PartRow key={part.id} part={part} />
          ))}
        </ul>

        {view.requestId !== null && (
          <p className="pt-6 text-small text-ink-soft">
            Request ID for support:{" "}
            <code className="font-mono break-all select-all">{view.requestId}</code>
          </p>
        )}
      </section>
    </main>
  );
}

/**
 * The answer to "is VIE working?". It is a live region, so a screen reader hears it when its words
 * change. A refresh with the same result changes nothing here, and stays silent.
 */
function Verdict({ view }: { view: StatusView }) {
  return (
    <div className={`transition-colors duration-200 ${BANDS[view.tone]}`}>
      <div className="mx-auto max-w-page px-5 py-10 sm:px-8 sm:py-16">
        <h1 className="pb-3 text-base font-semibold">System status</h1>
        <div
          role="status"
          aria-atomic="true"
          className="grid grid-cols-1 gap-x-16 gap-y-8 lg:grid-cols-[1fr_24rem]"
        >
          <div className="lg:last:col-span-2">
            <h2 className="max-w-[16ch] text-verdict font-bold text-balance wrap-break-word">
              {view.headline}
            </h2>
            <p className="max-w-[46ch] pt-4 text-lead text-pretty">{view.detail}</p>
          </div>
          {view.steps.length > 0 && <WhatToDo steps={view.steps} />}
        </div>
      </div>
    </div>
  );
}

function WhatToDo({ steps }: { steps: Step[] }) {
  return (
    <div>
      <h3 className="pb-3 text-title font-bold">What to do</h3>
      <ol className="list-decimal space-y-3 pl-5 marker:font-semibold">
        {steps.map(({ text, command }) => (
          <li key={text} className="pl-1">
            {text}
            {command !== undefined && (
              <>
                {" "}
                <code className="rounded-code bg-ground px-2 py-1 font-mono text-small whitespace-nowrap text-ink select-all">
                  {command}
                </code>
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function PartRow({ part }: { part: Part }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line py-5 md:grid md:grid-cols-[8rem_9rem_1fr_auto]">
      <h3 className="text-lead font-semibold">{part.name}</h3>
      <StateLabel state={part.state} />
      <p className="basis-full text-ink-soft">{part.purpose}</p>
      {part.latencyMs !== null && (
        <p className="basis-full text-small text-ink-soft tabular-nums">
          {describeLatency(part.latencyMs)}
        </p>
      )}
    </li>
  );
}
