"use client";

import { type Step } from "../../lib/where-vie-runs";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Band } from "../../ui/notice";
import { describeLatency, describeStatus, type Part } from "./describe-status";
import { StateLabel } from "./state-label";
import { useStatusChecks } from "./use-status-checks";

/** The page explains the bars with this number: 1 second. */
const FULL_BAR_MS = 1_000;

const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" });

export function SystemStatus() {
  const { last, askedToCheck, checkNow } = useStatusChecks();
  const view = describeStatus(last?.result ?? null);
  const hasSteps = view.steps.length > 0;

  return (
    <>
      <Band tone={view.tone}>
        <h1 className="pb-2 font-semibold">System status</h1>
        <div className="grid grid-cols-1 gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          {/*
           * The answer to "is VIE working?". A screen reader hears it when its words change. A refresh
           * with the same result changes nothing here, and stays silent.
           */}
          <div
            role="status"
            aria-atomic="true"
            className={`grid grid-cols-1 gap-x-12 gap-y-6 ${hasSteps ? "lg:col-span-2 lg:grid-cols-[minmax(0,1fr)_24rem]" : ""}`}
          >
            <div>
              <h2 className="max-w-[22ch] text-verdict font-bold text-balance wrap-break-word">
                {view.headline}
              </h2>
              <p className="max-w-[56ch] pt-3 text-lead text-pretty">{view.detail}</p>
            </div>
            {hasSteps && <WhatToDo steps={view.steps} />}
          </div>
          <div
            className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${hasSteps ? "" : "lg:flex-col lg:items-end"}`}
          >
            <Button blocked={askedToCheck} className="min-w-30" onClick={() => void checkNow()}>
              {askedToCheck ? "Checking…" : "Check now"}
            </Button>
            <p className="text-small tabular-nums">
              {last ? (
                <span className="inline-block">
                  Last checked{" "}
                  <time dateTime={last.finishedAt.toISOString()}>
                    {clock.format(last.finishedAt)}
                  </time>
                  .
                </span>
              ) : (
                <span className="inline-block">First check is running.</span>
              )}
            </p>
          </div>
        </div>
      </Band>

      <section aria-labelledby="parts">
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 pb-3">
          <h2 id="parts" className="text-title font-bold">
            What was checked
          </h2>
          {view.parts.some(({ latencyMs }) => latencyMs !== null) && (
            <p className="text-small text-ink-soft">
              A shorter bar is a faster answer. A full bar is 1 second or more.
            </p>
          )}
        </div>
        <ul
          role="list"
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3 sm:gap-4"
        >
          {view.parts.map((part) => (
            <li key={part.id}>
              <PartCard part={part} />
            </li>
          ))}
        </ul>
        {view.requestId !== null && (
          <p className="pt-5 text-small text-ink-soft">
            Request ID for support:{" "}
            <code className="font-mono break-all select-all">{view.requestId}</code>
          </p>
        )}
      </section>
    </>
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
                <code className="inline-block rounded-code bg-card px-2 py-1 font-mono text-small text-ink select-all wrap-anywhere">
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

function PartCard({ part: { name, state, purpose, latencyMs } }: { part: Part }) {
  return (
    <Card className="flex h-full flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pb-1.5">
        <h3 className="text-lead font-semibold">{name}</h3>
        <StateLabel state={state} />
      </div>
      <p className="text-ink-soft">{purpose}</p>
      {latencyMs !== null && (
        <div className="mt-auto pt-3">
          {/* The words below say the same. */}
          <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-code bg-idle-band">
            <div
              className="h-full min-w-1.5 rounded-code bg-ok"
              style={{ width: `${Math.min(latencyMs / FULL_BAR_MS, 1) * 100}%` }}
            />
          </div>
          <p className="pt-1.5 text-small text-ink-soft tabular-nums">
            {describeLatency(latencyMs)}
          </p>
        </div>
      )}
    </Card>
  );
}
