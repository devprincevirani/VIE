import { type AiModel, type AiModelsResponse, aiModelsResponseSchema } from "@vie/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getJson } from "../../lib/api";

export const REPEAT_AFTER_MS = 4_000;

export interface SavedAis {
  /** null before the first answer. */
  answer: AiModelsResponse | null;
  /** Why the last question got no answer. An earlier answer stays. */
  problem: string | null;
}

/** Asks for the saved AIs, and again when the person comes back to this tab. */
export function useAiModels() {
  const [saved, setSaved] = useState<SavedAis>({ answer: null, problem: null });
  const running = useRef<AbortController | null>(null);

  const askAgain = useCallback(async () => {
    if (running.current || document.hidden) return;
    const request = new AbortController();
    running.current = request;
    const next = await askForAis(request.signal);
    if (request.signal.aborted) return;
    running.current = null;
    setSaved((before) => ({ answer: next.answer ?? before.answer, problem: next.problem }));
  }, []);

  /** Shows a change at once. An answer that is still on its way may not know it yet. */
  const change = useCallback((update: (items: AiModel[]) => AiModel[]) => {
    running.current?.abort();
    running.current = null;
    setSaved(({ answer, problem }) => ({
      answer: answer && { ...answer, items: update(answer.items) },
      problem,
    }));
  }, []);

  useEffect(() => {
    const removed = new AbortController();
    const ask = () => void askAgain();
    document.addEventListener("visibilitychange", ask, { signal: removed.signal });
    ask();
    return () => {
      removed.abort();
      running.current?.abort();
      running.current = null;
    };
  }, [askAgain]);

  return { ...saved, askAgain, change };
}

async function askForAis(signal: AbortSignal): Promise<SavedAis> {
  try {
    return {
      answer: await getJson("/api/v1/ai-models", aiModelsResponseSchema, signal),
      problem: null,
    };
  } catch (error) {
    return {
      answer: null,
      problem: error instanceof ApiError ? error.message : "VIE did not answer.",
    };
  }
}

/** Repeats a question every few seconds, for as long as something is wrong. */
export function useRepeat(isNeeded: boolean, ask: () => Promise<void>): void {
  useEffect(() => {
    if (!isNeeded) return;
    const timer = setInterval(() => void ask(), REPEAT_AFTER_MS);
    return () => {
      clearInterval(timer);
    };
  }, [isNeeded, ask]);
}
