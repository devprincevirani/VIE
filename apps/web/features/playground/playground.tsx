"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AiPicker } from "./ai-picker";
import { findPhotoProblem } from "./check-photo";
import { PhotoBox } from "./photo-box";
import { type SentPhoto, startAnalysis, type Step } from "./start-analysis";
import { useChosenAi } from "./use-chosen-ai";
import { useIncomingFiles } from "./use-incoming-files";

const STEP_WORDS: Record<Step["name"], string> = {
  preparing: "Preparing the upload",
  uploading: "Uploading the photo",
  starting: "Starting the analysis",
};

export function Playground() {
  const router = useRouter();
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

  return (
    <main className="mx-auto max-w-page px-5 pt-4 pb-12 sm:px-8 sm:pt-8">
      <h1 className="text-title font-bold">Analyze a photo</h1>
      <p className="pt-1 pb-6 text-ink-soft">
        VIE finds the objects in your photo and draws a box around each one.
      </p>

      <div className="grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          <PhotoBox
            photo={photo?.file ?? null}
            isDragging={isDragging}
            disabled={isRunning}
            onFiles={choosePhoto}
          />
          <div role="alert">
            {/* A new key makes a screen reader read the same words again for the next file. */}
            {photoProblem && <Failure key={photoProblem.at} text={photoProblem.text} />}
          </div>
        </div>

        <div>
          <AiPicker
            items={items}
            chosen={chosen}
            state={aiState}
            disabled={isRunning}
            onChoose={choose}
          />
          <div role="alert">
            {saveProblem !== null && (
              <Failure text={`VIE did not save this choice for the next photos. ${saveProblem}`} />
            )}
          </div>
          <button
            type="button"
            aria-disabled={!canAnalyze}
            onClick={() => void analyze()}
            className="mt-4 min-h-12 w-full cursor-pointer rounded-control border border-transparent bg-ink px-4 font-semibold text-ground transition-[background-color,translate] duration-150 not-aria-disabled:hover:bg-ink-soft not-aria-disabled:active:translate-y-px aria-disabled:cursor-default aria-disabled:bg-idle-band aria-disabled:text-ink-soft"
          >
            Analyze
          </button>
          <Progress step={step} />
          <div role="alert">{failure !== null && <Failure text={failure} />}</div>
        </div>
      </div>
    </main>
  );
}

/** Only the words are announced, once for each step. The percentage would interrupt all the time. */
function Progress({ step }: { step: Step | null }) {
  const percent = step?.name === "uploading" ? Math.floor(step.share * 100) : null;
  return (
    <div className={step ? "pt-4" : ""}>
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
          className="mt-2 block h-2 w-full appearance-none overflow-hidden rounded-full border-0 bg-line [&::-moz-progress-bar]:bg-ok [&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-ok"
        />
      )}
    </div>
  );
}

function Failure({ text }: { text: string }) {
  return <p className="mt-4 rounded-control bg-bad-band p-4 text-bad-ink wrap-anywhere">{text}</p>;
}
