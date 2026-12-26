import { useId, useRef, useState } from "react";
import { ApiError, deleteAt } from "./api";
import { OUTLINE_BUTTON } from "./buttons";

interface DeleteButtonProps {
  /** What it deletes, such as "photo". */
  thing: string;
  /** Tells buttons for the same thing apart. Only a screen reader needs it. */
  name?: string;
  path: string;
  /** What is lost and what stays. */
  children: React.ReactNode;
  onDeleted: () => void;
}

/** Asks first, because nothing that is deleted can come back. */
export function DeleteButton({ thing, name, path, children, onDeleted }: DeleteButtonProps) {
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
      <button
        type="button"
        className={OUTLINE_BUTTON}
        onClick={() => {
          setProblem(null);
          dialog.current?.showModal();
        }}
      >
        Delete {thing}
        {name !== undefined && <span className="sr-only">: {name}</span>}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-meaning`}
        className="m-auto w-[min(30rem,calc(100vw-2.5rem))] rounded-control border border-line bg-ground p-5 text-ink backdrop:bg-[#000]/60 sm:p-8"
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
          <button
            type="button"
            className={OUTLINE_BUTTON}
            onClick={() => {
              dialog.current?.close();
            }}
          >
            Keep {thing}
          </button>
          <button
            type="button"
            aria-disabled={isDeleting}
            onClick={() => void deleteIt()}
            className="min-h-11 cursor-pointer rounded-control border border-transparent bg-bad-band px-4 font-semibold text-bad-ink active:translate-y-px aria-disabled:cursor-default aria-disabled:opacity-60"
          >
            {isDeleting ? "Deleting…" : `Delete ${thing}`}
          </button>
        </div>
      </dialog>
    </>
  );
}
