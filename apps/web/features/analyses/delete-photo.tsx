import { useRef, useState } from "react";
import { ApiError, deleteAt } from "../../lib/api";
import { OUTLINE_BUTTON } from "./buttons";

/** Asks first, because a deleted photo cannot come back. */
export function DeletePhoto({ imageId, onDeleted }: { imageId: string; onDeleted: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const deletePhoto = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setProblem(null);
    try {
      await deleteAt(`/api/v1/images/${imageId}`);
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
        Delete photo
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="delete-title"
        aria-describedby="delete-meaning"
        className="m-auto w-[min(30rem,calc(100vw-2.5rem))] rounded-control border border-line bg-ground p-5 text-ink backdrop:bg-[#000]/60 sm:p-8"
      >
        <h2 id="delete-title" className="text-title font-bold">
          Delete this photo?
        </h2>
        <p id="delete-meaning" className="pt-2">
          VIE deletes the photo and its own copies. You cannot undo this. The list of objects stays.
          Other results of the same photo also lose their picture.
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
            Keep photo
          </button>
          <button
            type="button"
            aria-disabled={isDeleting}
            onClick={() => void deletePhoto()}
            className="min-h-11 cursor-pointer rounded-control border border-transparent bg-bad-band px-4 font-semibold text-bad-ink active:translate-y-px aria-disabled:cursor-default aria-disabled:opacity-60"
          >
            {isDeleting ? "Deleting…" : "Delete photo"}
          </button>
        </div>
      </dialog>
    </>
  );
}
