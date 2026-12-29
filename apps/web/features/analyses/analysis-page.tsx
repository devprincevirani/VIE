"use client";

import { type AiModel, type Analysis } from "@vie/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { Button, ButtonLink } from "../../ui/button";
import { Notice } from "../../ui/notice";
import { Facts, PageTitle } from "../../ui/page";
import { isBuiltIn } from "../ai-models/describe-ai";
import { useAiModels, useRepeat } from "../ai-models/use-ai-models";
import { AnnotatedPhoto } from "./annotated-photo";
import { AnswerPanel } from "./answer-panel";
import { AnswerView } from "./answer-view";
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
import { type AttributeFilter, matches } from "./filter-objects";
import { type AnalysisView, followAnalysis } from "./follow-analysis";
import { ObjectPanel } from "./object-panel";
import { readAnswer } from "./read-answer";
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
  const [selected, setSelected] = useState<readonly number[]>([]);
  const [filter, setFilter] = useState<AttributeFilter | null>(null);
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
  const heading = headingOf(view);
  const objects = analysis ? numberObjects(analysis) : [];
  const hasObjects = objects.length > 0;
  const isWaiting = analysis !== null && !isFinished(analysis);
  const photo = image?.status === "ready" ? image : null;
  const data = analysis?.data ?? null;
  /** The list has only what has a place on the photo. */
  const aboutPhoto = analysis && hasObjects ? readAnswer(analysis).rest : null;
  const hasPanel = hasObjects || isWaiting || data !== null;

  /** The photo shows one object with its name. A group only shows its boxes. */
  const chosen = selected.length === 1 ? (selected[0] ?? null) : null;
  const choose = (number: number | null) => {
    setSelected(number === null ? [] : [number]);
  };

  const hidePhoto = () => {
    setDeletedHere(true);
    setSelected([]);
    setView((before) => ({ ...before, image: null, photoDeleted: true }));
  };
  const showOnly = (next: AttributeFilter | null) => {
    setFilter(next);
    setSelected([]);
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
      {/* A phone shows the photo first, and these buttons after it. */}
      <div className="flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-8">
        <PageTitle
          live
          title={heading.title}
          intro={heading.detail}
          tone={isBad ? "bad" : undefined}
        />
        {!isBad && actions && (
          <div className="flex flex-wrap gap-2.5 max-lg:order-last max-lg:pt-5 lg:self-end lg:pb-5">
            {actions}
          </div>
        )}
        <div className="min-w-0 lg:col-span-2">
          {isBad && actions && <div className="flex flex-wrap gap-2.5 pb-5">{actions}</div>}
          {problem !== null && !notFound && analysis !== null && (
            <Notice role="alert" tone="bad" className="mb-4">
              {problem} Trying again.
            </Notice>
          )}
          {photoDeleted && (
            <PhotoDeleted hasResult={hasObjects || data !== null} takeFocus={deletedHere} />
          )}
          <div
            className={`flex flex-col gap-4 ${hasPanel && !photoDeleted ? "lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_21rem]" : ""}`}
          >
            {!photoDeleted && (photo || isWaiting) && (
              // On a phone it stays in view, so a box is visible while its name is chosen in a long list.
              // With very large text the list needs the whole screen.
              <div className="bg-ground max-lg:[@media(min-height:36rem)]:sticky max-lg:[@media(min-height:36rem)]:top-0 max-lg:[@media(min-height:36rem)]:z-2">
                <AnnotatedPhoto
                  image={photo}
                  objects={objects}
                  isWaiting={isWaiting}
                  selected={chosen}
                  isShown={({ number, object }) =>
                    selected.length > 1 ? selected.includes(number) : matches(object, filter)
                  }
                  checks={checks}
                  onSelect={choose}
                />
              </div>
            )}
            {isWaiting && <WaitingSteps analysis={analysis} isPhotoReady={photo !== null} />}
            {data !== null && !hasObjects && (
              <AnswerPanel
                data={data}
                fileName={`vie-${id}`}
                // As high as the photo next to it, and never lower than a few lines.
                className={photoDeleted ? "" : "lg:h-0 lg:min-h-[max(100%,24rem)]"}
              />
            )}
            {analysis && hasObjects && (
              <ObjectPanel
                objects={objects}
                photo={
                  photo?.display_url && photo.width && photo.height
                    ? { address: photo.display_url, ratio: photo.width / photo.height }
                    : null
                }
                checks={checks}
                onCheck={setCheck}
                selected={selected}
                onSelect={photoDeleted ? null : setSelected}
                filter={filter}
                onFilter={showOnly}
                fileName={`vie-${id}`}
                analysisId={id}
                answer={data}
                // As high as the photo next to it, and never lower than a few lines.
                className={photoDeleted ? "" : "lg:h-0 lg:min-h-[max(100%,28rem)]"}
              />
            )}
          </div>
          {aboutPhoto && (
            <section aria-labelledby="about" className="max-w-prose space-y-2 pt-5">
              <h2 id="about" className="text-title font-bold">
                About the photo
              </h2>
              <AnswerView data={aboutPhoto} />
            </section>
          )}
          {analysis && !isWaiting && (
            <div className="pt-5">
              <Facts facts={factsOf(analysis)} />
            </div>
          )}
        </div>
      </div>
    </>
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

function factsOf(analysis: Analysis): [name: string, value: string][] {
  const model = analysis.executions.at(-1)?.model;
  return [
    ["AI", analysis.ai_name],
    ...(model === undefined ? [] : [["Model", model] satisfies [string, string]]),
    ["Template", describeTemplate(analysis)],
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
