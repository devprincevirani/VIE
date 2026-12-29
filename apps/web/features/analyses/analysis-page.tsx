"use client";

import type { AiModel, Analysis, Image } from "@vie/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { Button, ButtonLink } from "../../ui/button";
import { Notice } from "../../ui/notice";
import { Facts, PageTitle } from "../../ui/page";
import { useIsAdmin } from "../accounts/account";
import { isBuiltIn } from "../ai-models/describe-ai";
import { useAiModels, useRepeat } from "../ai-models/use-ai-models";
import { AnnotatedPhoto } from "./annotated-photo";
import { AnswerPanel } from "./answer-panel";
import { createAnalysis } from "./create-analysis";
import { DeletePhoto } from "./delete-photo";
import {
  describeAnalysis,
  fieldInWords,
  formatSeconds,
  type Heading,
  isFinished,
  numberObjects,
  secondsBetween,
  valueInWords,
} from "./describe-analysis";
import { type AnalysisView, followAnalysis } from "./follow-analysis";
import { ObjectData } from "./object-data";
import { readAnswer } from "./read-answer";
import { ResultView } from "./result-view";
import { useChecks } from "./use-checks";
import { WaitingSteps } from "./waiting-steps";

export function AnalysisPage({ id }: { id: string }) {
  const [view, setView] = useState<AnalysisView>({
    analysis: null,
    image: null,
    photoDeleted: false,
    problem: null,
    notFound: false,
  });
  const [showsData, setShowsData] = useState(false);
  const [checks, setCheck] = useChecks(id);
  const [deletedHere, setDeletedHere] = useState(false);

  useEffect(() => {
    const stop = new AbortController();
    void followAnalysis(id, stop.signal, setView);
    return () => {
      stop.abort();
    };
  }, [id]);

  const { analysis, image, photoDeleted, problem, notFound } = view;
  const heading = headingOf(view, useIsAdmin());
  const objects = analysis ? numberObjects(analysis) : [];
  const hasObjects = objects.length > 0;
  const isWaiting = analysis !== null && !isFinished(analysis);
  const photo = image?.status === "ready" ? image : null;
  const data = analysis?.data ?? null;
  const hidePhoto = () => {
    setDeletedHere(true);
    setView((before) => ({ ...before, image: null, photoDeleted: true }));
  };
  const actions = (notFound || (analysis && !isWaiting)) && (
    <>
      {analysis?.status === "failed" && image && image.status !== "rejected" && (
        <TryAgain analysis={analysis} imageId={image.id} />
      )}
      {analysis && image && <DeletePhoto imageId={image.id} onDeleted={hidePhoto} />}
      <ButtonLink href="/" tone="solid" icon="plus">
        Analyze another photo
      </ButtonLink>
    </>
  );
  const isBad = heading.tone === "bad";

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2.5 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
        {/* Between a tablet and a wide screen, the title has a line for itself. */}
        <div className={hasObjects ? "lg:max-xl:col-span-3" : "col-span-2"}>
          <PageTitle
            live
            title={heading.title}
            intro={
              analysis && hasObjects ? (
                <ShortFacts lead={leadOf(analysis)} facts={factsOf(analysis)} />
              ) : (
                heading.detail
              )
            }
            tone={isBad ? "bad" : undefined}
          />
        </div>
        {hasObjects && (
          <Button
            icon={showsData ? "photo" : "table"}
            className="justify-self-start max-lg:self-start lg:mb-5 lg:self-end"
            onClick={() => {
              setShowsData(!showsData);
            }}
          >
            {showsData ? "Result" : "Data"}
          </Button>
        )}
        {/* A phone shows the photo first, and these buttons after it. */}
        {!isBad && actions && (
          <div className="flex flex-wrap gap-2.5 max-lg:order-last max-lg:col-span-2 max-lg:pt-5 lg:self-end lg:pb-5 lg:max-xl:col-span-2 lg:max-xl:justify-end">
            {actions}
          </div>
        )}
        <div className="col-span-2 min-w-0 lg:col-span-3">
          {isBad && actions && <div className="flex flex-wrap gap-2.5 pb-5">{actions}</div>}
          {problem !== null && !notFound && analysis !== null && (
            <Notice role="alert" tone="bad" className="mb-4">
              {problem} Trying again.
            </Notice>
          )}
          {photoDeleted && (
            <PhotoDeleted hasResult={hasObjects || data !== null} takeFocus={deletedHere} />
          )}
          {analysis && hasObjects ? (
            showsData ? (
              <ObjectData
                objects={objects}
                checks={checks}
                fileName={`vie-${id}`}
                analysis={analysis}
                answerJson={data && JSON.stringify(data, null, 2)}
              />
            ) : (
              <ResultView
                analysis={analysis}
                objects={objects}
                image={photo}
                photoDeleted={photoDeleted}
                checks={checks}
                onCheck={setCheck}
              />
            )
          ) : (
            <div
              className={`flex flex-col gap-4 ${(isWaiting || data !== null) && !photoDeleted ? "lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_21rem]" : ""}`}
            >
              {!photoDeleted && (photo || isWaiting) && (
                <div className="bg-ground max-lg:[@media(min-height:36rem)]:sticky max-lg:[@media(min-height:36rem)]:top-0 max-lg:[@media(min-height:36rem)]:z-2">
                  <PlainPhoto image={photo} isWaiting={isWaiting} />
                </div>
              )}
              {isWaiting && <WaitingSteps analysis={analysis} isPhotoReady={photo !== null} />}
              {data !== null && (
                <AnswerPanel
                  data={data}
                  fileName={`vie-${id}`}
                  // As high as the photo next to it, and never lower than a few lines.
                  className={photoDeleted ? "" : "lg:h-0 lg:min-h-[max(100%,24rem)]"}
                />
              )}
            </div>
          )}
          {analysis && !isWaiting && (!hasObjects || showsData) && (
            <div className="pt-5">
              <Facts facts={factsOf(analysis)} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/** Nothing was found on it, or not yet. */
function PlainPhoto({ image, isWaiting }: { image: Image | null; isWaiting: boolean }) {
  return (
    <AnnotatedPhoto
      image={image}
      objects={[]}
      isWaiting={isWaiting}
      selected={[]}
      pointed={null}
      onPoint={() => undefined}
      isShown={() => true}
      checks={new Map()}
      onSelect={() => undefined}
    />
  );
}

/** On one line under the title. A screen reader also gets the name of each. The data has all of them. */
function ShortFacts({
  lead,
  facts,
}: {
  /** The most important one. It comes first. */
  lead: [name: string, value: string] | null;
  facts: [name: string, value: string][];
}) {
  const shown = [...(lead ? [lead] : []), ...facts.filter(([name]) => name !== "Model")];
  return (
    <span className="flex flex-wrap gap-x-2 max-sm:text-small">
      {shown.map(([name, value], index) => (
        <span key={name}>
          <span className="sr-only">{name}: </span>
          <span className={lead && index === 0 ? "font-semibold text-ink" : ""}>{value}</span>
          {index < shown.length - 1 && (
            <span aria-hidden="true" className="pl-2">
              ·
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

function headingOf(
  { analysis, image, problem, notFound }: AnalysisView,
  isAdmin: boolean,
): Heading {
  if (notFound) {
    return {
      tone: "bad",
      title: "Analysis not found",
      detail: "It does not exist. Check the address, or analyze a photo again.",
    };
  }
  if (analysis) return describeAnalysis(analysis, image, isAdmin);
  if (problem !== null) {
    return { tone: "bad", title: "Cannot load the result", detail: `${problem} Trying again.` };
  }
  return { tone: "idle", title: "Loading", detail: "Getting the result." };
}

/** Takes the focus when the photo was deleted here, because the button that had it is gone. */
function PhotoDeleted({ hasResult, takeFocus }: { hasResult: boolean; takeFocus: boolean }) {
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (takeFocus) text.current?.focus();
  }, [takeFocus]);
  return (
    <Notice ref={text} tabIndex={-1} className="mb-4">
      The photo was deleted. {hasResult && "What the AI found is still here."}
    </Notice>
  );
}

/** A short text about the whole photo at the start of an answer, such as the kind of room. */
function leadOf(analysis: Analysis): [name: string, value: string] | null {
  const { objects, rest } = readAnswer(analysis);
  if (objects.length === 0 || rest === null || Array.isArray(rest)) return null;
  const [name, value] = Object.entries(rest)[0] ?? [];
  return name !== undefined && typeof value === "string" && value !== "" && value.length <= 40
    ? [fieldInWords(name), valueInWords(value)]
    : null;
}

function factsOf(analysis: Analysis): [name: string, value: string][] {
  const model = analysis.executions.at(-1)?.model;
  return [
    ["Template", describeTemplate(analysis)],
    ["AI", analysis.ai_name],
    ...(model === undefined ? [] : [["Model", model] satisfies [string, string]]),
    ...(analysis.finished_at === null
      ? []
      : [
          [
            "Total time",
            formatSeconds(secondsBetween(analysis.created_at, analysis.finished_at)),
          ] satisfies [string, string],
        ]),
  ];
}

/** The one that comes with VIE has no versions that a person made, so its number says nothing. */
function describeTemplate({ profile, data, executions }: Analysis): string {
  const isCustom = data !== null || executions.some(({ task }) => task === "extract");
  return isCustom ? `${profile.name}, version ${profile.version}` : profile.name;
}

/** Appears when the saved AIs are known. "Analyze another photo" is there from the start. */
function TryAgain({ analysis, imageId }: { analysis: Analysis; imageId: string }) {
  const { answer, askAgain } = useAiModels();
  useRepeat(answer === null, askAgain);
  return findAisToRetry(analysis, answer?.items ?? []).map((ai) => (
    <TryAgainWith key={ai.id} ai={ai} imageId={imageId} profileId={analysis.profile.id} />
  ));
}

/**
 * The same AI, and the ones that come with VIE. No other: a photo that stayed on this computer must
 * not go online without the choice on the upload page, which says where it goes.
 */
function findAisToRetry(analysis: Analysis, items: AiModel[]): AiModel[] {
  // An analysis knows only the name of its AI. Two models on one platform can have the same name.
  // Old results say "Local AI". No AI has that name now, so they get only the ones of VIE.
  const model = analysis.executions.at(-1)?.model;
  const sameName = items.filter(
    ({ ai, platform_name }) => ai === analysis.ai && platform_name === analysis.ai_name,
  );
  const same =
    sameName.find((item) => item.model === model || item.model_name === model) ??
    sameName.find(({ is_active }) => is_active) ??
    sameName[0];
  return [...new Set([same, ...items.filter(isBuiltIn)])].filter((ai) => ai !== undefined);
}

/** Uses the same photo, so nothing is uploaded again, and the same template. */
function TryAgainWith({
  ai,
  imageId,
  profileId,
}: {
  ai: AiModel;
  imageId: string;
  profileId: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<{ sending: boolean; problem: string | null }>({
    sending: false,
    problem: null,
  });

  const start = async () => {
    setState({ sending: true, problem: null });
    try {
      const { id } = await createAnalysis(imageId, ai.id, profileId);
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
      <Button blocked={state.sending} onClick={() => void start()}>
        {state.sending ? "Starting…" : `Try again with ${ai.platform_name}`}
      </Button>
      {state.problem !== null && (
        <p role="alert" className="basis-full text-bad">
          {state.problem}
        </p>
      )}
    </>
  );
}
