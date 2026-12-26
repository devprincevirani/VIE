import type { Analysis, AnalysisObject, Image } from "@vie/contracts";

/** "ceiling_light" becomes "Ceiling light". */
export function readable(name: string): string {
  const words = name.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export interface NumberedObject {
  /** Shown on the photo and in the list, to connect the two. */
  number: number;
  object: AnalysisObject;
}

/** Objects with the same name stand together in the list, and get numbers in that order. */
export function numberObjects(analysis: Analysis): NumberedObject[] {
  return analysis.images
    .flatMap(({ objects }) => objects)
    .toSorted((a, b) => a.label.localeCompare(b.label) || a.box.x - b.box.x)
    .map((object, index) => ({ number: index + 1, object }));
}

export const AI_NAMES = { local: "Local AI", online: "Google Gemini" } as const;

export interface Heading {
  title: string;
  detail: string;
  tone: "idle" | "ok" | "bad";
}

export function describeAnalysis(analysis: Analysis, image: Image | null): Heading {
  switch (analysis.status) {
    case "queued":
      return image?.status === "ready"
        ? { tone: "idle", title: "Waiting to start", detail: "The analysis starts in a moment." }
        : {
            tone: "idle",
            title: "Preparing the photo",
            detail: "VIE checks and resizes it first.",
          };
    case "running":
      return {
        tone: "idle",
        title: "Looking at the photo",
        detail:
          analysis.ai === "local"
            ? "The local AI works on this computer, one photo at a time. This can take a minute or more."
            : "Google Gemini usually needs a few seconds.",
      };
    case "completed": {
      const count = analysis.images.reduce((sum, { objects }) => sum + objects.length, 0);
      if (count === 0) {
        return {
          tone: "idle",
          title: "Nothing found",
          detail: "The AI saw no objects from the renovation list in this photo.",
        };
      }
      return {
        tone: "ok",
        title: count === 1 ? "1 object found" : `${count} objects found`,
        detail: "AI can miss objects or name them wrongly. Check the result before you rely on it.",
      };
    }
    case "failed":
      return {
        tone: "bad",
        title: "The analysis failed",
        detail: analysis.error?.detail ?? "Something went wrong.",
      };
    case "cancelled":
      return { tone: "idle", title: "Cancelled", detail: "This analysis was stopped." };
  }
}

export const isFinished = ({ status }: Analysis): boolean =>
  status === "completed" || status === "failed" || status === "cancelled";

export function secondsBetween(start: string, end: string | number): number {
  return Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000));
}

export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
