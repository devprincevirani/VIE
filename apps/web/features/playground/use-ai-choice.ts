import { type AiChoice, aiChoiceSchema } from "@vie/contracts";
import { useState, useSyncExternalStore } from "react";

const STORAGE_KEY = "vie.ai";

/**
 * The AI that the person chose, "local" until they choose. The saved choice is read only once, so a
 * change in another tab never moves the switch here.
 */
export function useAiChoice(): [AiChoice, (choice: AiChoice) => void] {
  const [chosen, setChosen] = useState<AiChoice | null>(null);
  const [getSaved] = useState(readOnce);
  // The server does not know the saved choice, so the first picture always shows "local".
  const saved = useSyncExternalStore(neverChanges, getSaved, () => "local" as const);

  const choose = (choice: AiChoice) => {
    setChosen(choice);
    try {
      localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      // Without storage, the choice lasts until the page closes.
    }
  };
  return [chosen ?? saved, choose];
}

function readOnce(): () => AiChoice {
  let saved: AiChoice | undefined;
  return () => (saved ??= readSaved());
}

function readSaved(): AiChoice {
  try {
    return aiChoiceSchema.catch("local").parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return "local";
  }
}

const neverChanges = () => () => undefined;
