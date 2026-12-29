import { type AiModel, aiModelSchema } from "@vie/contracts";
import { useRef, useState } from "react";
import { ApiError, sendJson } from "../../lib/api";
import { useIsAdmin } from "../accounts/account";
import { type AiProblem, describeAiProblem } from "../ai-models/describe-ai";
import { type SavedAis, useAiModels, useRepeat } from "../ai-models/use-ai-models";

export type AiState =
  | { name: "checking" }
  | { name: "ready" }
  /** Nobody has added an AI yet. */
  | { name: "empty" }
  | ({ name: "problem" } & AiProblem);

/**
 * The AI for the next photo: the active one, until the person chooses another. A change in another
 * tab never moves the choice here, because the photo could then go to another company than the
 * person expects. The active AI is the same for everyone, so only an admin changes it with a choice.
 */
export function useChosenAi() {
  const isAdmin = useIsAdmin();
  const { askAgain, ...saved } = useAiModels();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const wanted = useRef<string | null>(null);
  const isSaving = useRef(false);

  const items = saved.answer?.items ?? null;
  const active = items?.find(({ is_active }) => is_active);
  if (chosenId === null && active) setChosenId(active.id);

  const chosen = items?.find(({ id }) => id === chosenId) ?? null;
  const state = describeState(saved, chosenId, chosen, isAdmin);
  useRepeat(state.name === "problem", askAgain);

  /** One at a time, so the last choice always wins. */
  const save = async () => {
    if (isSaving.current) return;
    isSaving.current = true;
    let sent: string | null = null;
    let problem: string | null = null;
    while (wanted.current !== null && wanted.current !== sent) {
      sent = wanted.current;
      problem = await makeActive(sent);
    }
    isSaving.current = false;
    setSaveProblem(problem);
    // Perhaps the AI was deleted in another tab.
    if (problem !== null) void askAgain();
  };

  const choose = (id: string) => {
    setChosenId(id);
    setSaveProblem(null);
    if (!isAdmin) return;
    wanted.current = id;
    void save();
  };

  return { items, chosen, state, saveProblem, choose, askAgain };
}

/** Returns what went wrong, or null. */
async function makeActive(id: string): Promise<string | null> {
  try {
    await sendJson("/api/v1/ai-models/active", aiModelSchema, { method: "PUT", body: { id } });
    return null;
  } catch (error) {
    return error instanceof ApiError ? error.message : "VIE did not answer.";
  }
}

function describeState(
  { answer, problem }: SavedAis,
  chosenId: string | null,
  chosen: AiModel | null,
  isAdmin: boolean,
): AiState {
  if (problem !== null) return { name: "problem", title: "VIE is not ready.", advice: problem };
  if (answer === null) return { name: "checking" };
  if (answer.items.length === 0) return { name: "empty" };
  if (chosenId === null) {
    return { name: "problem", title: "No AI is in use.", advice: "Choose one." };
  }
  if (chosen === null) {
    return { name: "problem", title: "This AI was deleted.", advice: "Choose another one." };
  }
  const aiProblem = describeAiProblem(chosen, isAdmin);
  return aiProblem ? { name: "problem", ...aiProblem } : { name: "ready" };
}
