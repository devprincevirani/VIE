import { type RecognitionProfile } from "@vie/contracts";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ownKey, useUser } from "../accounts/account";
import { useRepeat } from "../ai-models/use-ai-models";
import { type SavedTemplates, useTemplates } from "../templates/use-templates";

const NAME = "vie-template";
/** In the address of the page Analyze, such as "/?template=<id>". */
const IN_ADDRESS = "template";

export type TemplateState =
  { name: "checking" } | { name: "ready" } | { name: "problem"; title: string; advice: string };

/**
 * The template for the next photo: the one in the address, else the last choice, else the one that
 * comes with VIE. After that only the person changes it, so nobody gets an answer they did not
 * expect.
 */
export function useChosenTemplate() {
  const { askAgain, ...saved } = useTemplates();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const key = ownKey(NAME, useUser());
  // The server knows neither, so the browser also starts without them.
  const linked = useSyncExternalStore(neverTells, readAddress, () => null);
  const remembered = useSyncExternalStore(
    neverTells,
    () => readRemembered(key),
    () => null,
  );

  const items = saved.answer?.items ?? null;
  const find = (id: string | null) => items?.find((item) => item.id === id);
  if (chosenId === null) {
    const first = find(linked) ?? find(remembered) ?? items?.find(({ is_built_in }) => is_built_in);
    if (first) setChosenId(first.id);
  }

  const chosen = find(chosenId) ?? null;
  const state = describeState(saved, chosen);
  useRepeat(saved.answer === null && saved.problem !== null, askAgain);

  // Who comes with a link chose the template on another page. The next photo starts with it too.
  const isFromLink = chosen !== null && chosen.id === linked;
  useEffect(() => {
    if (isFromLink) remember(key, linked);
  }, [isFromLink, key, linked]);

  const choose = (id: string) => {
    setChosenId(id);
    remember(key, id);
    cleanAddress();
  };

  const isLinkWrong = linked !== null && items !== null && !find(linked);
  return { items, chosen, state, isLinkWrong, choose, askAgain };
}

/** A template that is on the screen still works when a later question gets no answer. */
function describeState(
  { answer, problem }: SavedTemplates,
  chosen: RecognitionProfile | null,
): TemplateState {
  if (chosen !== null) return { name: "ready" };
  if (answer !== null) {
    return {
      name: "problem",
      title: "This template was deleted.",
      advice: "Choose another one.",
    };
  }
  if (problem !== null) {
    return { name: "problem", title: "The templates did not load.", advice: problem };
  }
  return { name: "checking" };
}

/** The address and the storage are read again each time the page is drawn. That is enough. */
const neverTells = () => () => undefined;

const readAddress = (): string | null => new URLSearchParams(location.search).get(IN_ADDRESS);

/** Without this, a reload would bring back the template of the link. */
function cleanAddress() {
  const address = new URL(location.href);
  if (!address.searchParams.has(IN_ADDRESS)) return;
  address.searchParams.delete(IN_ADDRESS);
  // Next.js adds its own state to this null.
  history.replaceState(null, "", address);
}

function readRemembered(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    // Some browsers block the storage. The choice then lasts until the page is closed.
    return null;
  }
}

function remember(key: string, id: string) {
  try {
    localStorage.setItem(key, id);
  } catch {
    // The same as above.
  }
}
