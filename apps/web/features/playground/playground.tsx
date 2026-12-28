"use client";

import { type AiModel, analysisListSchema } from "@vie/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useList } from "../../kit/use-list";
import { Button, TEXT_LINK } from "../../ui/button";
import { Icon } from "../../ui/icon";
import { Notice } from "../../ui/notice";
import { STAGE_GROUND } from "../../ui/stage";
import { whereThePhotoGoes } from "../ai-models/describe-ai";
import { isWaiting } from "../analyses/describe-analysis";
import { AiPicker } from "./ai-picker";
import { describeSize, findPhotoProblem } from "./check-photo";
import { ExampleStage } from "./example-stage";
import { FileButton } from "./file-button";
import { LatestPhotos } from "./latest-photos";
import { PhotoStage } from "./photo-stage";
import { type SentPhoto, startAnalysis, type Step } from "./start-analysis";
import { type AiState, useChosenAi } from "./use-chosen-ai";
import { useIncomingFiles } from "./use-incoming-files";

const STEP_WORDS: Record<Step["name"], string> = {
  preparing: "Preparing the upload",
  uploading: "Uploading the photo",
  starting: "Starting the analysis",
};

const AI_SECTION = "ai";

export function Playground() {
  const router = useRouter();
  const goesId = useId();
  // When this list does not load, the page only has fewer pictures.
  const { items: analyses } = useList("/api/v1/analyses", analysisListSchema, isWaiting);
  const [photo, setPhoto] = useState<SentPhoto | null>(null);
  const [photoProblem, setPhotoProblem] = useState<{ text: string; at: number } | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const { items, chosen, state: aiState, saveProblem, choose, askAgain } = useChosenAi();
  const running = useRef<AbortController | null>(null);
  const isRunning = step !== null;

  useEffect(
    () => () => {
      running.current?.abort();
      running.current = null;
    },
    [],
  );

  const choosePhoto = (files: FileList) => {
    const [file] = files;
    if (isRunning || !file) return;
    const problem = files.length > 1 ? "Choose one photo at a time." : findPhotoProblem(file);
    setPhotoProblem(problem === null ? null : { text: problem, at: Date.now() });
    if (problem !== null) return;
    setPhoto({ file, imageId: null, completed: false });
    setFailure(null);
  };
  const isDragging = useIncomingFiles(choosePhoto);

  const canAnalyze = photo !== null && chosen !== null && aiState.name === "ready" && !isRunning;
  const analyze = async () => {
    // The ref also stops a second press that comes before the page is drawn again.
    if (!canAnalyze || running.current) return;
    const run = new AbortController();
    running.current = run;
    setFailure(null);
    setPhotoProblem(null);
    try {
      const id = await startAnalysis(photo, chosen.id, { onStep: setStep, signal: run.signal });
      // Everything stays locked until the result page replaces this one.
      router.push(`/analyses/${id}`);
    } catch (error) {
      if (run.signal.aborted) return;
      running.current = null;
      setStep(null);
      setFailure(error instanceof Error ? error.message : "Something went wrong. Try again.");
      // The AI may be the reason, for example when it was deleted in another tab.
      void askAgain();
    }
  };

  const file = photo?.file ?? null;
  return (
    <div className="grid grid-cols-1 gap-8">
      <section
        className={`grid grid-cols-1 overflow-hidden rounded-panel md:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] ${STAGE_GROUND} ${isDragging && !isRunning ? "outline-3 -outline-offset-10 outline-focus outline-dashed" : ""}`}
      >
        {/* It lies above the picture, which may come out of its own half. */}
        <div className="relative z-1 grid grid-cols-1 content-center gap-4 px-[min(1.25rem,4vw)] pt-6 md:py-10 md:pr-0 md:pl-8 xl:pl-11">
          <h1 className="text-verdict font-bold text-balance wrap-break-word">
            {file ? "Ready to analyze" : "Turn a photo into data"}
          </h1>
          <div role="status">
            {file ? (
              <p className="font-semibold wrap-anywhere">
                {file.name}, {describeSize(file.size)}
              </p>
            ) : (
              <p className="max-w-[34ch] text-lead text-pretty">
                VIE finds the objects in your photo, counts them and shows where each one is.
              </p>
            )}
          </div>
          {file && <PhotoGoes id={goesId} chosen={chosen} state={aiState} />}
          <div className="flex flex-wrap gap-2.5">
            {file && (
              <Button
                tone="solid"
                size="large"
                blocked={!canAnalyze}
                aria-describedby={goesId}
                onClick={() => void analyze()}
                className="max-sm:w-full"
              >
                Analyze
              </Button>
            )}
            <FileButton
              label={file ? "Change photo" : "Choose photo"}
              tone={file ? "outline" : "solid"}
              size="large"
              {...(!file && { icon: "photo" as const })}
              disabled={isRunning}
              onFiles={choosePhoto}
              className="max-sm:grow max-sm:px-[min(0.75rem,3vw)]"
            />
            {/* Some Android phones offer only the gallery on the other button. */}
            <FileButton
              label="Take photo"
              capture
              size="large"
              disabled={isRunning}
              onFiles={choosePhoto}
              className="max-sm:grow max-sm:px-[min(0.75rem,3vw)] not-pointer-coarse:hidden"
            />
          </div>
          {!file && (
            <p className="max-w-[38ch] text-small text-pretty">
              <span className="pointer-coarse:hidden">Or drop or paste one here. </span>
              JPEG, PNG, WebP or HEIC, up to 20&nbsp;MB.
            </p>
          )}
          <div>
            <Progress step={step} />
            <div role="alert">
              {/* A new key makes a screen reader read the same words again for the next file. */}
              {photoProblem && (
                <Notice key={photoProblem.at} tone="bad">
                  {photoProblem.text}
                </Notice>
              )}
            </div>
            <div role="alert">{failure !== null && <Notice tone="bad">{failure}</Notice>}</div>
          </div>
        </div>
        <div role="status" className="h-72 self-center md:h-116">
          {file ? (
            // A new file starts again with a new picture.
            <PhotoStage key={`${file.name} ${file.size} ${file.lastModified}`} photo={file} />
          ) : (
            <ExampleStage analyses={analyses} />
          )}
        </div>
      </section>

      <div>
        <AiPicker
          id={AI_SECTION}
          items={items}
          chosen={chosen}
          state={aiState}
          disabled={isRunning}
          onChoose={choose}
        />
        <div role="alert">
          {saveProblem !== null && (
            <Notice tone="bad" className="mt-3">
              {`VIE did not save this choice for the next photos. ${saveProblem}`}
            </Notice>
          )}
        </div>
      </div>

      <LatestPhotos analyses={analyses} />
    </div>
  );
}

/** Next to the button that sends the photo, so nobody has to look for it. */
function PhotoGoes({ id, chosen, state }: { id: string; chosen: AiModel | null; state: AiState }) {
  return (
    <div id={id} className="grid gap-1">
      {chosen && (
        <p className="flex items-start gap-2.5">
          <Icon name={chosen.ai === "local" ? "laptop" : "cloud"} className="mt-0.5 size-5.5" />
          <span className="min-w-0 wrap-anywhere">
            {whereThePhotoGoes(chosen.ai, chosen.platform_name)}
          </span>
        </p>
      )}
      {state.name === "problem" && (
        <p>
          VIE cannot analyze it yet.{" "}
          <a href={`#${AI_SECTION}`} className={TEXT_LINK}>
            See why
          </a>
        </p>
      )}
    </div>
  );
}

/** Only the words are announced, once for each step. The percentage would interrupt all the time. */
function Progress({ step }: { step: Step | null }) {
  const percent = step?.name === "uploading" ? Math.floor(step.share * 100) : null;
  return (
    <div>
      <div className="flex justify-between gap-4">
        <p role="status">{step && STEP_WORDS[step.name]}</p>
        {percent !== null && (
          <span aria-hidden="true" className="tabular-nums">
            {percent}%
          </span>
        )}
      </div>
      {percent !== null && (
        <progress
          aria-label="Upload"
          max={100}
          value={percent}
          className="mt-2 block h-2 w-full appearance-none overflow-hidden rounded-full border-0 bg-line [&::-moz-progress-bar]:bg-signal [&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-signal"
        />
      )}
    </div>
  );
}
