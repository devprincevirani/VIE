import type { Analysis, AnalysisObject, Image } from "@vie/contracts";
import { MARK_COLORS, pickColors } from "./pick-colors";

/**
 * "ceiling_light" and "ceilingLight" become "Ceiling light". Words with spaces are readable already. A
 * label can also be a name from the photo, so "iPhone" and "McDonald" stay in one piece.
 */
export function readable(name: string): string {
  if (/\s/.test(name)) return name;
  const words = (/^\p{Ll}{2,}/u.test(name) ? splitCamelCase(name) : name).replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Capitals that belong together stay so, such as "URL" in "photoURL". */
const splitCamelCase = (name: string): string =>
  name
    .split(/(?<=[\p{Ll}\p{N}])(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})/u)
    .map((word) => (/^\p{Lu}\p{Ll}/u.test(word) ? word.toLowerCase() : word))
    .join(" ");

export interface NumberedObject {
  /** Shown on the photo and in the list, to connect the two. */
  number: number;
  /** Of its box, and of its number on the photo and in the list. */
  color: string;
  object: AnalysisObject;
}

/**
 * Objects with the same name stand together in the list, and get numbers in that order. In an
 * answer that a person designed, the numbers follow the answer instead.
 */
export function numberObjects(analysis: Analysis): NumberedObject[] {
  const found = analysis.images.flatMap(({ objects }) => objects);
  const objects =
    analysis.data === null
      ? found.toSorted((a, b) => a.label.localeCompare(b.label) || a.box.x - b.box.x)
      : found;
  const colors = pickColors(objects.map(({ box }) => box));
  return objects.map((object, index) => ({
    number: index + 1,
    color: colors[index] ?? MARK_COLORS[0],
    object,
  }));
}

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
        // Also true while the photo waits behind others. The answer does not say which one it is.
        title: "Waiting for the AI",
        detail:
          analysis.ai === "local"
            ? "A photo can take a minute or more on this computer. The local AI looks at one photo at a time, so earlier photos go first."
            : `${analysis.ai_name} usually needs a few seconds.`,
      };
    case "completed": {
      if (analysis.data !== null) {
        return {
          tone: "ok",
          title: "The answer is ready",
          detail: "AI can be wrong. Check the answer before you rely on it.",
        };
      }
      const count = analysis.images.reduce((sum, { objects }) => sum + objects.length, 0);
      if (count === 0) {
        return {
          tone: "idle",
          title: "Nothing found",
          detail: "The AI saw no objects from its list in this photo.",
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
        detail: describeError(analysis),
      };
    case "cancelled":
      return { tone: "idle", title: "Cancelled", detail: "This analysis was stopped." };
  }
}

function describeError({ ai, error }: Analysis): string {
  if (!error) return "Something went wrong.";
  return ai === "local" && error.code === "provider_unavailable"
    ? `${error.detail} Open AI models to see what to do.`
    : error.detail;
}

export const isFinished = ({ status }: Pick<Analysis, "status">): boolean =>
  status === "completed" || status === "failed" || status === "cancelled";

export function secondsBetween(start: string, end: string | number): number {
  return Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000));
}

export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** It can still get a result, so a list looks for news. */
export const isWaiting = (analysis: Pick<Analysis, "status">): boolean => !isFinished(analysis);

const day = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });

/** The day in words, for the title above the photos of that day. */
export const dayOf = ({ created_at }: Pick<Analysis, "created_at">): string =>
  day.format(new Date(created_at));
