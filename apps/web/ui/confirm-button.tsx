import { useId, useRef, useState } from "react";
import { ApiError } from "../lib/api";
import { Button } from "./button";
import type { IconName } from "./icon";

interface ConfirmButtonProps<Result> {
  /** What it does, such as "Delete photo". The button that does it says the same. */
  action: string;
  /** Tells buttons for the same thing apart. Only a screen reader needs it. */
  name?: string | undefined;
  tone?: "outline" | "quiet";
  icon?: IconName;
  /** Such as "Delete this photo?" */
  question: string;
  /** What happens then, and what stays. */
  children: React.ReactNode;
  /** The answer that changes nothing. */
  no?: string;
  /** On the button while it works. */
  busy: string;
  /** What it does cannot be undone, or stops someone. */
  isDanger?: boolean;
  /** Throws ApiError when it fails. The question then stays open and says why. */
  onConfirm: () => Promise<Result>;
  onDone: (result: Result) => void;
}

/** Asks before it does something that a person may not expect. */
export function ConfirmButton<Result>({
  action,
  name,
  tone = "outline",
  icon,
  question,
  children,
  no = "Cancel",
  busy,
  isDanger = false,
  onConfirm,
  onDone,
}: ConfirmButtonProps<Result>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [isWorking, setIsWorking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const confirm = async () => {
    if (isWorking) return;
    setIsWorking(true);
    setProblem(null);
    try {
      const result = await onConfirm();
      dialog.current?.close();
      onDone(result);
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "VIE did not answer.");
    }
    setIsWorking(false);
  };

  return (
    <>
      <Button
        tone={tone}
        {...(icon && { icon })}
        onClick={() => {
          setProblem(null);
          dialog.current?.showModal();
        }}
      >
        {action}
        {name !== undefined && <span className="sr-only">: {name}</span>}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-meaning`}
        className="m-auto w-[min(30rem,calc(100vw-2.5rem))] rounded-panel border border-line bg-card p-5 text-ink backdrop:bg-[#000]/60 sm:p-8"
      >
        <h2 id={`${id}-title`} className="text-title font-bold wrap-anywhere">
          {question}
        </h2>
        <p id={`${id}-meaning`} className="pt-2 wrap-anywhere">
          {children}
        </p>
        <div role="alert">{problem !== null && <p className="pt-4 text-bad">{problem}</p>}</div>
        {/* The safe answer comes first, so it has the focus when the question opens. */}
        <div className="flex flex-wrap gap-3 pt-6">
          <Button
            onClick={() => {
              dialog.current?.close();
            }}
          >
            {no}
          </Button>
          <Button
            tone={isDanger ? "danger" : "solid"}
            blocked={isWorking}
            onClick={() => void confirm()}
          >
            {isWorking ? busy : action}
          </Button>
        </div>
      </dialog>
    </>
  );
}
