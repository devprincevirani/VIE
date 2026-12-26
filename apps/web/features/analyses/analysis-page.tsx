"use client";

import { type AiModel, type Analysis } from "@vie/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { OUTLINE_BUTTON, SOLID_BUTTON } from "../../lib/buttons";
import { isBuiltIn } from "../ai-models/describe-ai";
import { useAiModels, useRepeat } from "../ai-models/use-ai-models";
import { AnnotatedPhoto } from "./annotated-photo";
import { createAnalysis } from "./create-analysis";
import { DeletePhoto } from "./delete-photo";
import {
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

export function AnalysisPage({ id }: { id: string }) {
  const [view, setView] = useState<AnalysisView>({
    analysis: null,
    image: null,
    photoDeleted: false,
    problem: null,
    notFound: false,
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [deletedHere, setDeletedHere] = useState(false);

  useEffect(() => {
    const stop = new AbortController();
    void followAnalysis(id, stop.signal, setView);
    return () => {
      stop.abort();
    };
  }, [id]);

  const { analysis, image, photoDeleted, problem, notFound } = view;
  const objects = analysis ? numberObjects(analysis) : [];
  const finished = analysis !== null && isFinished(analysis);
  const hidePhoto = () => {
    setDeletedHere(true);
    setView((before) => ({ ...before, image: null, photoDeleted: true }));
  };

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
          {photoDeleted && <PhotoDeleted hasObjects={objects.length > 0} takeFocus={deletedHere} />}
          {image?.status === "ready" && (
            // Stays in view, so a box is visible while its name is chosen in a long list.
            <div className="sticky top-0 z-1 bg-ground lg:top-6">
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
                {photoDeleted
                  ? "Their boxes were on the deleted photo."
                  : "Choose an object to see only its box on the photo."}
              </p>
              <ObjectList
                objects={objects}
                selected={selected}
                onSelect={photoDeleted ? null : setSelected}
              />
            </section>
          )}
        </div>
        {finished && <Facts analysis={analysis} />}
        <div className="flex flex-wrap items-center gap-3 pt-8">
          {analysis?.status === "failed" && image && image.status !== "rejected" && (
            <TryAgain analysis={analysis} imageId={image.id} />
          )}
          {(notFound || finished) && (
            <Link href="/" className={SOLID_BUTTON}>
              Analyze another photo
            </Link>
          )}
          {finished && image && <DeletePhoto imageId={image.id} onDeleted={hidePhoto} />}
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
      Time since you started: {formatSeconds(secondsBetween(since, now))}
    </p>
  );
}

/** Takes the focus when the photo was deleted here, because the button that had it is gone. */
function PhotoDeleted({ hasObjects, takeFocus }: { hasObjects: boolean; takeFocus: boolean }) {
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (takeFocus) text.current?.focus();
  }, [takeFocus]);
  return (
    <p ref={text} tabIndex={-1} className="rounded-control bg-idle-band p-5 text-idle-ink">
      The photo was deleted. {hasObjects && "What the AI found is still here."}
    </p>
  );
}

function Facts({ analysis }: { analysis: Analysis }) {
  const model = analysis.executions.at(-1)?.model;
  const facts = [
    ["AI", analysis.ai_name],
    ...(model === undefined ? [] : [["Model", model]]),
    ...(analysis.finished_at === null
      ? []
      : [["Total time", formatSeconds(secondsBetween(analysis.created_at, analysis.finished_at))]]),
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

/** Appears when the saved AIs are known. "Analyze another photo" is there from the start. */
function TryAgain({ analysis, imageId }: { analysis: Analysis; imageId: string }) {
  const { answer, askAgain } = useAiModels();
  useRepeat(answer === null, askAgain);
  return findAisToRetry(analysis, answer?.items ?? []).map((ai) => (
    <TryAgainWith key={ai.id} ai={ai} imageId={imageId} />
  ));
}

/**
 * The same AI, and the one that comes with VIE. No other: a photo that stayed on this computer must
 * not go online without the choice on the upload page, which says where it goes.
 */
function findAisToRetry(analysis: Analysis, items: AiModel[]): AiModel[] {
  // An analysis knows only the name of its AI. Two models on one platform have the same name.
  const model = analysis.executions.at(-1)?.model;
  const sameName = items.filter(
    ({ ai, platform_name }) => ai === analysis.ai && platform_name === analysis.ai_name,
  );
  const same =
    sameName.find((item) => item.model === model || item.model_name === model) ??
    sameName.find(({ is_active }) => is_active) ??
    sameName[0];
  const builtIn = items.find(isBuiltIn);
  return [...new Set([same, builtIn])].filter((ai) => ai !== undefined);
}

/** Uses the same photo, so nothing is uploaded again. */
function TryAgainWith({ ai, imageId }: { ai: AiModel; imageId: string }) {
  const router = useRouter();
  const [state, setState] = useState<{ sending: boolean; problem: string | null }>({
    sending: false,
    problem: null,
  });

  const start = async () => {
    if (state.sending) return;
    setState({ sending: true, problem: null });
    try {
      const { id } = await createAnalysis(imageId, ai.id);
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
        className={OUTLINE_BUTTON}
      >
        {state.sending ? "Starting…" : `Try again with ${ai.platform_name}`}
      </button>
      {state.problem !== null && (
        <p role="alert" className="basis-full text-bad">
          {state.problem}
        </p>
      )}
    </>
  );
}
