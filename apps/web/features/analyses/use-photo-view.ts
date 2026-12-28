import { useState, useSyncExternalStore } from "react";
import type { StageMode } from "../../ui/stage";

const KEY = "vie-photo-view";

/** Flat, where every object is in its place, until a person chooses 3D. The choice stays. */
export function usePhotoView(): [view: StageMode, choose: (view: StageMode) => void] {
  const atStart = useSyncExternalStore(neverChanges, readView, () => "flat" as const);
  const [chosen, setChosen] = useState<StageMode | null>(null);
  return [
    chosen ?? atStart,
    (view) => {
      setChosen(view);
      saveView(view);
    },
  ];
}

const neverChanges = () => () => undefined;

function readView(): StageMode {
  try {
    return localStorage.getItem(KEY) === "3d" ? "3d" : "flat";
  } catch {
    // Some browsers block the storage. The choice then lasts until the page is closed.
    return "flat";
  }
}

function saveView(view: StageMode) {
  try {
    localStorage.setItem(KEY, view);
  } catch {
    // The same as above.
  }
}
