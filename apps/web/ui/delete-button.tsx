import { useId, useRef, useState } from "react";
import { ApiError, deleteAt } from "../lib/api";
import { Button } from "./button";

interface DeleteButtonProps {
  /** What it deletes, such as "photo". */
  thing: string;
  /** Tells buttons for the same thing apart. Only a screen reader needs it. */
  name?: string;
  path: string;
  /** What is lost and what stays. */
  children: React.ReactNode;
  tone?: "outline" | "quiet";
  onDeleted: () => void;
}

/** Asks first, because nothing that is deleted can come back. */
export function DeleteButton({
  thing,
  name,
  path,
  children,
  tone = "outline",
  onDeleted,
}: DeleteButtonProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [isDeleting, setIsDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const deleteIt = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setProblem(null);
    try {
      await deleteAt(path);
      dialog.current?.close();
      onDeleted();
    } catch (error) {
      setIsDeleting(false);
      setProblem(error instanceof ApiError ? error.message : "VIE did not answer.");
    }
  };

  return (
    <>
      <Button
        tone={tone}
        // A quiet button stands in a row with others, where a phone has no space for an icon.
        {...(tone === "outline" && { icon: "trash" as const })}
        onClick={() => {
          setProblem(null);
          dialog.current?.showModal();
        }}
      >
        Delete {thing}
        {name !== undefined && <span className="sr-only">: {name}</span>}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-meaning`}
        className="m-auto w-[min(30rem,calc(100vw-2.5rem))] rounded-panel border border-line bg-card p-5 text-ink backdrop:bg-[#000]/60 sm:p-8"
      >
        <h2 id={`${id}-title`} className="text-title font-bold">
          Delete this {thing}?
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
            Keep {thing}
          </Button>
          <Button tone="danger" blocked={isDeleting} onClick={() => void deleteIt()}>
            {isDeleting ? "Deleting…" : `Delete ${thing}`}
          </Button>
        </div>
      </dialog>
    </>
  );
}
