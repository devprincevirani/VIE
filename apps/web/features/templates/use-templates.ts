import {
  type RecognitionProfilesResponse,
  recognitionProfilesResponseSchema,
} from "@vie/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getJson } from "../../lib/api";

export interface SavedTemplates {
  /** null before the first answer. */
  answer: RecognitionProfilesResponse | null;
  /** Why the last question got no answer. An earlier answer stays. */
  problem: string | null;
}

/** Asks for the saved templates, and again when the person comes back to this tab. */
export function useTemplates() {
  const [saved, setSaved] = useState<SavedTemplates>({ answer: null, problem: null });
  const running = useRef<AbortController | null>(null);

  const askAgain = useCallback(async () => {
    if (document.hidden) return;
    // The newest question wins, because it knows the newest change.
    running.current?.abort();
    const request = new AbortController();
    running.current = request;
    const next = await askForTemplates(request.signal);
    if (request.signal.aborted) return;
    running.current = null;
    setSaved((before) => ({ answer: next.answer ?? before.answer, problem: next.problem }));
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

  return { ...saved, askAgain };
}

async function askForTemplates(signal: AbortSignal): Promise<SavedTemplates> {
  try {
    return {
      answer: await getJson(
        "/api/v1/recognition-profiles",
        recognitionProfilesResponseSchema,
        signal,
      ),
      problem: null,
    };
  } catch (error) {
    return {
      answer: null,
      problem: error instanceof ApiError ? error.message : "VIE did not answer.",
    };
  }
}
