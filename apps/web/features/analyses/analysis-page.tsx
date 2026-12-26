"use client";

import { type Analysis, analysisSchema, type Image } from "@vie/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, sendJson } from "../../lib/api";
import { AnnotatedPhoto } from "./annotated-photo";
import {
  AI_NAMES,
  describeAnalysis,
  formatSeconds,
  type Heading,
  isFinished,
  numberObjects,
  secondsBetween,
} from "./describe-analysis";
import { type AnalysisView, followAnalysis } from "./follow-analysis";
import { ObjectList } from "./object-list";

const BANDS: Record<Heading["tone"], string> = {
  idle: "bg-idle-band text-idle-ink",
  ok: "bg-ok-band text-ok-ink",
  bad: "bg-bad-band text-bad-ink",
};

const LINK_BUTTON =
  "inline-flex min-h-11 items-center rounded-control bg-ink px-4 font-semibold text-ground hover:bg-ink-soft active:translate-y-px";

export function AnalysisPage({ id }: { id: string }) {
  const [view, setView] = useState<AnalysisView>({
    analysis: null,
    image: null,
    problem: null,
    notFound: false,
  });
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    const stop = new AbortController();
    void followAnalysis(id, stop.signal, setView);
    return () => {
      stop.abort();
    };
  }, [id]);

  const { analysis, image, problem, notFound } = view;
  const objects = analysis ? numberObjects(analysis) : [];
  const showsPhoto = image?.status === "ready";

  return (
    <main>
      <Band heading={headingOf(view)} analysis={analysis} />
      <div className="mx-auto max-w-page px-5 py-8 sm:px-8 sm:py-10">
        {problem !== null && !notFound && analysis !== null && (
          <p role="alert" className="pb-6 text-bad">
            {problem} Trying again.
          </p>
        )}
        <div
          className={
            objects.length > 0
              ? "grid grid-cols-1 items-start gap-x-10 gap-y-8 lg:grid-cols-[1fr_20rem]"
              : ""
          }
        >
          {showsPhoto && (
            <div className="lg:sticky lg:top-6">
              <AnnotatedPhoto
                image={image}
                objects={objects}
                selected={selected}
                onSelect={setSelected}
              />
            </div>
          )}
          {objects.length > 0 && (
            <section aria-labelledby="objects">
              <h2 id="objects" className="pb-1 text-title font-bold">
                What the AI found
              </h2>
              <p className="pb-4 text-small text-ink-soft">
                Choose an object to see only its box on the photo.
              </p>
              <ObjectList objects={objects} selected={selected} onSelect={setSelected} />
            </section>
          )}
        </div>
        {analysis && isFinished(analysis) && <Facts analysis={analysis} />}
        <div className="flex flex-wrap items-center gap-3 pt-8">
          {analysis?.status === "failed" && image?.status !== "rejected" && (
            <TryAgain analysis={analysis} image={image} />
          )}
          {(notFound || (analysis && isFinished(analysis))) && (
            <Link href="/" className={LINK_BUTTON}>
              Analyze another photo
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}

function headingOf({ analysis, image, problem, notFound }: AnalysisView): Heading {
  if (notFound) {
    return {
      tone: "bad",
      title: "Analysis not found",
      detail: "It does not exist. Check the address, or analyze a photo again.",
    };
  }
  if (analysis) return describeAnalysis(analysis, image);
  if (problem !== null) {
    return { tone: "bad", title: "Cannot load the result", detail: `${problem} Trying again.` };
  }
  return { tone: "idle", title: "Loading", detail: "Getting the result." };
}

/** A live region: a screen reader hears each new state once. The running time stays silent. */
function Band({ heading, analysis }: { heading: Heading; analysis: Analysis | null }) {
  return (
    <div className={`transition-colors duration-200 ${BANDS[heading.tone]}`}>
      <div className="mx-auto max-w-page px-5 py-8 sm:px-8 sm:py-10">
        <div role="status" aria-atomic="true">
          <h1 className="text-verdict font-bold text-balance wrap-break-word">{heading.title}</h1>
          <p className="max-w-[60ch] pt-3 text-lead text-pretty">{heading.detail}</p>
        </div>
        {analysis && !isFinished(analysis) && <RunningTime since={analysis.created_at} />}
      </div>
    </div>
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
    <p className="pt-3 font-semibold tabular-nums">
      Time so far: {formatSeconds(secondsBetween(since, now))}
    </p>
  );
}

function Facts({ analysis }: { analysis: Analysis }) {
  const model = analysis.executions.at(-1)?.model;
  const facts = [
    ["AI", AI_NAMES[analysis.ai]],
    ...(model === undefined ? [] : [["Model", model]]),
    ...(analysis.finished_at === null
      ? []
      : [["Time", formatSeconds(secondsBetween(analysis.created_at, analysis.finished_at))]]),
  ];
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-4 pt-8">
      {facts.map(([name, value]) => (
        <div key={name}>
          <dt className="text-small text-ink-soft">{name}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Uses the same photo and the same AI, so nothing is uploaded again. */
function TryAgain({ analysis, image }: { analysis: Analysis; image: Image | null }) {
  const router = useRouter();
  const [state, setState] = useState<{ sending: boolean; problem: string | null }>({
    sending: false,
    problem: null,
  });

  const start = async () => {
    if (state.sending || !image) return;
    setState({ sending: true, problem: null });
    try {
      const { id } = await sendJson("/api/v1/analyses", analysisSchema, {
        image_ids: [image.id],
        ai: analysis.ai,
      });
      router.push(`/analyses/${id}`);
    } catch (error) {
      setState({
        sending: false,
        problem: error instanceof ApiError ? error.message : "VIE did not answer.",
      });
    }
  };

  return (
    <>
      <button
        type="button"
        aria-disabled={state.sending}
        onClick={() => void start()}
        className="min-h-11 cursor-pointer rounded-control border border-ink px-4 font-semibold hover:bg-idle-band active:translate-y-px aria-disabled:cursor-default aria-disabled:text-ink-soft"
      >
        {state.sending ? "Starting…" : `Try again with ${AI_NAMES[analysis.ai]}`}
      </button>
      {state.problem !== null && (
        <p role="alert" className="basis-full text-bad">
          {state.problem}
        </p>
      )}
    </>
  );
}
