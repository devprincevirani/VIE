import { useSyncExternalStore } from "react";

/** What a person says about one object that the AI found. */
export interface Check {
  verdict: "right" | "wrong";
  /** The right name, when the AI used a wrong one. Written like the names of the AI. */
  label?: string;
}
/** By the ID of the object. The answer of the AI itself never changes. */
export type Checks = ReadonlyMap<string, Check>;

const isCheck = (value: unknown): value is Check =>
  typeof value === "object" &&
  value !== null &&
  "verdict" in value &&
  (value.verdict === "right" || value.verdict === "wrong") &&
  (!("label" in value) || typeof value.label === "string");

const NONE: Checks = new Map();
const keyOf = (analysisId: string) => `vie-checks-${analysisId}`;

/** The same Map until something changes, because React compares it. */
const known = new Map<string, Checks>();
const listeners = new Set<() => void>();

function read(analysisId: string): Checks {
  const before = known.get(analysisId);
  if (before) return before;
  let checks = NONE;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keyOf(analysisId)) ?? "{}");
    if (typeof saved === "object" && saved !== null) {
      checks = new Map(
        Object.entries(saved).filter((entry): entry is [string, Check] => isCheck(entry[1])),
      );
    }
  } catch {
    // Blocked storage, or text that is not from VIE. Nothing is checked then.
  }
  known.set(analysisId, checks);
  return checks;
}

function write(analysisId: string, checks: Checks) {
  known.set(analysisId, checks);
  try {
    if (checks.size === 0) localStorage.removeItem(keyOf(analysisId));
    else localStorage.setItem(keyOf(analysisId), JSON.stringify(Object.fromEntries(checks)));
  } catch {
    // Some browsers block the storage. The checks then last until the page is closed.
  }
  for (const listener of listeners) listener();
}

function listen(onChange: () => void): () => void {
  /** Another tab changed it. */
  const onStorage = () => {
    known.clear();
    onChange();
  };
  listeners.add(onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Saved in this browser only, until Core can keep corrections. */
export function useChecks(
  analysisId: string,
): [checks: Checks, setCheck: (objectId: string, check: Check | null) => void] {
  const checks = useSyncExternalStore(
    listen,
    () => read(analysisId),
    () => NONE,
  );
  return [
    checks,
    (objectId, check) => {
      const next = new Map(read(analysisId));
      if (check) next.set(objectId, check);
      else next.delete(objectId);
      write(analysisId, next);
    },
  ];
}

/** The name to show: the one that a person gave, or else the one of the AI. */
export const nameOf = ({ id, label }: { id: string; label: string }, checks: Checks): string =>
  checks.get(id)?.label ?? label;

/** Nothing like the AI said is there. With a better name, something is. */
export const isNotThere = (id: string, checks: Checks): boolean => {
  const check = checks.get(id);
  return check?.verdict === "wrong" && check.label === undefined;
};

/** "Kitchen cabinet" becomes "kitchen_cabinet", like the names of the AI. */
export const toLabel = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, "_")
    .replaceAll(/^_+|_+$/g, "");

/** Only for tests, where one page follows another without a reload. */
export const forgetChecks = (): void => {
  known.clear();
};
