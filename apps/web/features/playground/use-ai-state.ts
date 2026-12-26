import { type AiChoice, type AiOption, aiOptionsResponseSchema } from "@vie/contracts";
import { useEffect, useState } from "react";
import { ApiError, getJson } from "../../lib/api";

export const REPEAT_AFTER_MS = 4_000;

export type AiState =
  { name: "checking" } | { name: "ready" } | { name: "problem"; title: string; advice: string };

type Answer = { options: AiOption[] } | { error: string };

/** Asks whether the chosen AI can work, and asks again every few seconds until it can. */
export function useAiState(ai: AiChoice): AiState {
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    const stopped = new AbortController();
    const { signal } = stopped;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let asking = false;

    const ask = async () => {
      clearTimeout(timer);
      if (asking || document.hidden) return;
      asking = true;
      const next = await askForOptions(signal);
      asking = false;
      if (signal.aborted) return;
      setAnswer(next);
      if (describeAi(next, ai).name !== "ready") {
        timer = setTimeout(() => void ask(), REPEAT_AFTER_MS);
      }
    };
    const askInBackground = () => void ask();

    document.addEventListener("visibilitychange", askInBackground, { signal });
    askInBackground();
    return () => {
      clearTimeout(timer);
      stopped.abort();
    };
  }, [ai]);

  return describeAi(answer, ai);
}

async function askForOptions(signal: AbortSignal): Promise<Answer> {
  try {
    return await getJson("/api/v1/ai-options", aiOptionsResponseSchema, signal);
  } catch (error) {
    return { error: error instanceof ApiError ? error.message : "" };
  }
}

function describeAi(answer: Answer | null, ai: AiChoice): AiState {
  if (answer === null) return { name: "checking" };
  if ("error" in answer) {
    return { name: "problem", title: "VIE is not ready.", advice: answer.error };
  }
  const option = answer.options.find((candidate) => candidate.ai === ai);
  if (option?.available) return { name: "ready" };

  const name = ai === "local" ? "The local AI" : "Google Gemini";
  switch (option?.unavailable_reason) {
    case "starting":
      return {
        name: "problem",
        title: `${name} is starting.`,
        advice: "Wait a moment. This page keeps checking.",
      };
    case "no_key":
      return {
        name: "problem",
        title: `${name} has no key.`,
        advice: "Add GEMINI_API_KEY to .env.local and restart VIE.",
      };
    default:
      return {
        name: "problem",
        title: `${name} is not running.`,
        advice:
          ai === "local"
            ? "Open Docker Desktop, then restart VIE. This page keeps checking."
            : "Restart VIE. This page keeps checking.",
      };
  }
}
