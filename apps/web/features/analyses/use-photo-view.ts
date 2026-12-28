import { useState, useSyncExternalStore } from "react";
import type { StageMode } from "../../ui/stage";

const KEY = "vie-photo-view";
/** The same as "lg" in Tailwind. */
const IS_WIDE = "(min-width: 64rem)";

/** Flat or 3D: the last choice of the person, or what fits the screen. */
export function usePhotoView(): [view: StageMode, choose: (view: StageMode) => void] {
  // The server knows neither, so the page starts flat there and in the browser.
  const atStart = useSyncExternalStore(listenToWidth, readView, () => "flat" as const);
  const [chosen, setChosen] = useState<StageMode | null>(null);
  return [
    chosen ?? atStart,
    (view) => {
      setChosen(view);
      saveView(view);
    },
  ];
}

function listenToWidth(onChange: () => void): () => void {
  const wide = window.matchMedia(IS_WIDE);
  wide.addEventListener("change", onChange);
  return () => {
    wide.removeEventListener("change", onChange);
  };
}

function readView(): StageMode {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // Some browsers block the storage. The choice then lasts until the page is closed.
  }
  if (saved === "flat" || saved === "3d") return saved;
  return window.matchMedia(IS_WIDE).matches ? "3d" : "flat";
}

function saveView(view: StageMode) {
  try {
    localStorage.setItem(KEY, view);
  } catch {
    // The same as above.
  }
}
