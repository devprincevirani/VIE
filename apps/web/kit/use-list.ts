import { useEffect, useEffectEvent, useState } from "react";
import { ApiError, getJson, type Schema } from "../lib/api";
import { useChanges } from "./changes";

export const REFRESH_AFTER_MS = 4_000;

export interface Item {
  id: string;
}
/** The answer of every list in the API of VIE. */
export interface ListAnswer<T extends Item> {
  items: T[];
  /** null or missing when there are no older items. */
  next_cursor?: string | null | undefined;
}

export interface ListState<T extends Item> {
  items: T[];
  /** undefined before the first answer, null after the last page. */
  nextCursor: string | null | undefined;
  loading: boolean;
  problem: string | null;
  /** The page that failed, for "Try again". undefined is the first page. */
  failedCursor: string | undefined;
  /** A person pressed the button, which stays while it works so that it keeps the focus. */
  askedForMore: boolean;
  /** The first item that "Show older" added. The button may be gone, so this item gets the focus. */
  firstNew: number | null;
}

/** Loads a list page by page, and looks again while one of its items can still change. */
export function useList<T extends Item>(
  from: string,
  schema: Schema<ListAnswer<T>>,
  canChange: (item: T) => boolean = () => false,
): ListState<T> & { loadMore: () => void } {
  const [list, setList] = useState<ListState<T>>({
    items: [],
    nextCursor: undefined,
    loading: true,
    problem: null,
    failedCursor: undefined,
    askedForMore: false,
    firstNew: null,
  });

  const load = async (cursor: string | undefined, signal?: AbortSignal) => {
    try {
      const path = cursor === undefined ? from : `${from}?cursor=${encodeURIComponent(cursor)}`;
      const page = await getJson(path, schema, signal);
      setList((before) => ({
        ...before,
        items: cursor === undefined ? page.items : [...before.items, ...page.items],
        nextCursor: page.next_cursor ?? null,
        loading: false,
        problem: null,
        askedForMore: false,
        firstNew: before.askedForMore ? (cursor === undefined ? 0 : before.items.length) : null,
      }));
    } catch (error) {
      if (signal?.aborted) return;
      const message = error instanceof ApiError ? error.message : "VIE did not answer.";
      setList((before) => ({
        ...before,
        loading: false,
        askedForMore: false,
        problem: message,
        failedCursor: cursor,
      }));
    }
  };
  const loadFirst = useEffectEvent((signal: AbortSignal) => load(undefined, signal));

  useEffect(() => {
    const stop = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- It is set after the answer arrives.
    void loadFirst(stop.signal);
    return () => {
      stop.abort();
    };
  }, [from]);
  useChanges(from, () => void load(undefined));

  const isWaiting = list.items.some(canChange);
  const refresh = useEffectEvent((signal: AbortSignal) => {
    if (document.hidden) return;
    getJson(from, schema, signal).then(
      (page) => {
        const newest = new Map(page.items.map((item) => [item.id, item]));
        setList((before) => ({
          ...before,
          items: before.items.map((item) => newest.get(item.id) ?? item),
        }));
      },
      // The next try comes soon.
      () => undefined,
    );
  });
  useEffect(() => {
    if (!isWaiting) return;
    const stop = new AbortController();
    const timer = setInterval(() => {
      refresh(stop.signal);
    }, REFRESH_AFTER_MS);
    return () => {
      clearInterval(timer);
      stop.abort();
    };
  }, [isWaiting]);

  const loadMore = () => {
    if (list.loading) return;
    setList((before) => ({ ...before, loading: true, askedForMore: true, problem: null }));
    void load(list.problem === null ? (list.nextCursor ?? undefined) : list.failedCursor);
  };
  return { ...list, loadMore };
}
