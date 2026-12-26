import { useEffect, useEffectEvent, useState } from "react";

/**
 * Takes files that are dropped or pasted anywhere on the page. A file dropped beside the photo box
 * would otherwise open in the browser and close this page.
 * Returns true while a file is held above the page.
 */
export function useIncomingFiles(onFiles: (files: FileList) => void): boolean {
  const [isDragging, setIsDragging] = useState(false);
  const receive = useEffectEvent(onFiles);

  useEffect(() => {
    const removed = new AbortController();
    const { signal } = removed;

    const dragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      setIsDragging(true);
    };
    const dragLeave = (event: DragEvent) => {
      // Without a related element, the pointer has left the window.
      if (event.relatedTarget === null) setIsDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      setIsDragging(false);
      receive(event.dataTransfer.files);
    };
    const paste = (event: ClipboardEvent) => {
      if (event.clipboardData && event.clipboardData.files.length > 0) {
        event.preventDefault();
        receive(event.clipboardData.files);
      }
    };

    window.addEventListener("dragover", dragOver, { signal });
    window.addEventListener("dragleave", dragLeave, { signal });
    window.addEventListener("drop", drop, { signal });
    window.addEventListener("paste", paste, { signal });
    return () => {
      removed.abort();
    };
  }, []);

  return isDragging;
}
