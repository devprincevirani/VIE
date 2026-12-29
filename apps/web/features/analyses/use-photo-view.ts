import { useState, useSyncExternalStore } from "react";

/** The objects marked on the photo, the photo alone, or the objects lifted off it. */
export type PhotoView = "objects" | "photo" | "3d";

const KEY = "vie-photo-view";

/**
 * Objects in their place, until a person chooses 3D. That choice stays. "Photo" does not, because the
 * next result would then open without anything that the AI found.
 */
export function usePhotoView(): [view: PhotoView, choose: (view: PhotoView) => void] {
  const atStart = useSyncExternalStore(neverChanges, readView, () => "objects" as const);
  const [chosen, setChosen] = useState<PhotoView | null>(null);
  return [
    chosen ?? atStart,
    (view) => {
      setChosen(view);
      saveView(view);
    },
  ];
}

const neverChanges = () => () => undefined;

function readView(): PhotoView {
  try {
    return localStorage.getItem(KEY) === "3d" ? "3d" : "objects";
  } catch {
    // Some browsers block the storage. The choice then lasts until the page is closed.
    return "objects";
  }
}

function saveView(view: PhotoView) {
  try {
    localStorage.setItem(KEY, view === "3d" ? "3d" : "flat");
  } catch {
    // The same as above.
  }
}
