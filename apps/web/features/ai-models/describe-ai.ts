import { type AiModel } from "@vie/contracts";

/** One of the AIs that come with VIE. They always stay, so other AIs can fall back to them. */
export const isBuiltIn = ({ platform }: Pick<AiModel, "platform">): boolean => platform === "local";

/** For a sentence, such as "Groq, qwen/qwen3.8-27b". */
export const fullName = ({ platform_name, model_name }: AiModel): string =>
  `${platform_name}, ${model_name}`;

/** Takes an AI or a platform: people read this before and after they save one. */
export function whereThePhotoGoes(ai: AiModel["ai"], name: string): string {
  return ai === "local"
    ? "Runs on this computer. The photo is not sent to anyone."
    : `Sends the photo to ${name}.`;
}

/** Why the next photo takes longer, or null when it does not. */
export const describeLoading = ({ available, needs_loading }: AiModel): string | null =>
  available && needs_loading
    ? "The first photo takes about 10 to 15 seconds longer, because this AI must load first."
    : null;

export interface AiProblem {
  title: string;
  advice: string;
}

/**
 * Why an AI cannot work now and what to do, or null when it can. Every page can show these words.
 * Only an admin can change an AI.
 */
export function describeAiProblem(ai: AiModel, isAdmin = true): AiProblem | null {
  if (ai.available) return null;
  // They run in one program, so they stop together.
  const name = isBuiltIn(ai) ? "The local AI" : ai.platform_name;
  switch (ai.unavailable_reason) {
    case "starting":
      return {
        title: `${name} is starting.`,
        advice: "Wait a moment. This page keeps checking.",
      };
    case "no_key":
      return {
        title: `${name} has no key.`,
        advice: isAdmin
          ? "Add one with Change on the page AI models."
          : "Ask an admin to add one, or choose another AI.",
      };
    default:
      return {
        title: `${name} is not running.`,
        advice:
          ai.ai === "local" && !isBuiltIn(ai)
            ? `Start ${name} on this computer. This page keeps checking.`
            : "Open Status to see what to do. This page keeps checking.",
      };
  }
}
