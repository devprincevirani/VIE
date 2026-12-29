import type { Analysis, AnalysisObject, Image } from "@vie/contracts";
import { MARK_COLORS, pickColors } from "./pick-colors";
import { readAnswer } from "./read-answer";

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

/** A value of an attribute. All of them are text, also the ones that mean yes or no. */
export function valueInWords(value: string): string {
  if (value === "true") return "Yes";
  if (value === "false") return "No";
  return nameInWords(value);
}

/** With a capital at its start. An AI writes "coffee table" and "Floor" in the same answer. */
export function nameInWords(name: string): string {
  const words = readable(name);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A field inside another one, such as "paint.main_color", becomes "Paint, main color". */
export const fieldInWords = (name: string): string =>
  name
    .split(".")
    .map((part, index) => (index === 0 ? readable(part) : readable(part).toLowerCase()))
    .join(", ");

/** How sure the AI is, from 0 to 1, when a person asked for that in their template. */
export function certaintyIn(name: string, value: string): number | null {
  const share = Number(value);
  const isAsked = /confidence|certainty|probability/i.test(name);
  return isAsked && value !== "" && share >= 0 && share <= 1 ? share : null;
}

export interface NumberedObject {
  /** Shown on the photo and in the list, to connect the two. */
  number: number;
  /** Of its box, and of its number on the photo and in the list. */
  color: string;
  object: AnalysisObject;
}

/**
 * Objects with the same name stand together in the list, and get numbers in that order. The names go
 * by the alphabet. In an answer that a person designed, they keep the order of the answer.
 */
export function numberObjects(analysis: Pick<Analysis, "data" | "images">): NumberedObject[] {
  const objects =
    analysis.data === null
      ? analysis.images
          .flatMap((image) => image.objects)
          .toSorted((a, b) => a.label.localeCompare(b.label) || a.box.x - b.box.x)
      : [
          ...Map.groupBy(readAnswer(analysis).objects, ({ label }) => sameNameKey(label)).values(),
        ].flat();
  const colors = pickColors(objects.map(({ box }) => box));
  return objects.map((object, index) => ({
    number: index + 1,
    color: colors[index] ?? MARK_COLORS[0],
    object,
  }));
}

/** "Coffee table" and "coffee_table" are one name. */
export const sameNameKey = (name: string): string => readable(name).toLowerCase();

export interface Heading {
  title: string;
  detail: string;
  tone: "idle" | "ok" | "bad";
}

export function describeAnalysis(
  analysis: Analysis,
  image: Image | null,
  /** Only an admin can open the page AI models. */
  isAdmin: boolean,
): Heading {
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
      const count = analysis.images.reduce((sum, { objects }) => sum + objects.length, 0);
      if (analysis.data !== null && count === 0) {
        return {
          tone: "ok",
          title: "The answer is ready",
          detail: "AI can be wrong. Check the answer before you rely on it.",
        };
      }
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
        detail: describeError(analysis, isAdmin),
      };
    case "cancelled":
      return { tone: "idle", title: "Cancelled", detail: "This analysis was stopped." };
  }
}

function describeError({ ai, error }: Analysis, isAdmin: boolean): string {
  if (!error) return "Something went wrong.";
  return ai === "local" && error.code === "provider_unavailable"
    ? `${error.detail} ${isAdmin ? "Open AI models to see what to do." : "Ask an admin what to do, or choose another AI."}`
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
