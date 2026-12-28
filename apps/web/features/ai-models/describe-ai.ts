import { type AiModel } from "@vie/contracts";

/** The AI that comes with VIE. It always stays, so other AIs can fall back to it. */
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

export interface AiProblem {
  title: string;
  advice: string;
}

/** Why an AI cannot work now and what to do, or null when it can. Every page can show these words. */
export function describeAiProblem(ai: AiModel): AiProblem | null {
  if (ai.available) return null;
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
        advice: "Add one with Change on the page AI models.",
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
