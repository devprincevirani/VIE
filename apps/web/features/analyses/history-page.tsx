"use client";

import { analysisListSchema, type AnalysisSummary, imageSchema } from "@vie/contracts";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, getJson } from "../../lib/api";
import { AI_NAMES } from "./describe-analysis";

const clock = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

interface History {
  items: AnalysisSummary[];
  /** undefined before the first answer, null after the last page. */
  nextCursor: string | null | undefined;
  loading: boolean;
  problem: string | null;
}

export function HistoryPage() {
  const [history, setHistory] = useState<History>({
    items: [],
    nextCursor: undefined,
    loading: true,
    problem: null,
  });
  const { items, nextCursor, loading, problem } = history;

  const load = async (cursor: string | undefined, signal?: AbortSignal) => {
    try {
      const page = await getJson(
        `/api/v1/analyses${cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`}`,
        analysisListSchema,
        signal,
      );
      setHistory((before) => ({
        items: cursor === undefined ? page.items : [...before.items, ...page.items],
        nextCursor: page.next_cursor,
        loading: false,
        problem: null,
      }));
    } catch (error) {
      if (signal?.aborted) return;
      const message = error instanceof ApiError ? error.message : "VIE did not answer.";
      setHistory((before) => ({ ...before, loading: false, problem: message }));
    }
  };

  useEffect(() => {
    const stop = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- It is set after the answer arrives.
    void load(undefined, stop.signal);
    return () => {
      stop.abort();
    };
  }, []);

  const loadMore = () => {
    if (loading) return;
    setHistory((before) => ({ ...before, loading: true, problem: null }));
    void load(nextCursor ?? undefined);
  };

  const isEmpty = items.length === 0 && nextCursor === null;
  const canLoad = problem !== null || typeof nextCursor === "string";

  return (
    <main className="mx-auto max-w-page px-5 py-10 sm:px-8 sm:py-14">
      <h1 className="text-verdict font-bold">History</h1>
      <p className="pt-3 pb-8 text-lead text-ink-soft">
        {isEmpty ? "No photo has been analyzed yet." : "Every analyzed photo, newest first."}
      </p>

      {items.length > 0 && (
        <ul role="list" className="border-t border-line">
          {items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </ul>
      )}

      {problem !== null && (
        <p role="alert" className="pt-6 text-bad">
          {problem}
        </p>
      )}
      {loading && items.length === 0 && <p role="status">Loading…</p>}
      {isEmpty && (
        <Link
          href="/"
          className="inline-flex min-h-11 items-center rounded-control bg-ink px-4 font-semibold text-ground hover:bg-ink-soft active:translate-y-px"
        >
          Analyze a photo
        </Link>
      )}
      {canLoad && (
        <button
          type="button"
          aria-disabled={loading}
          onClick={loadMore}
          className="mt-6 min-h-11 cursor-pointer rounded-control border border-ink px-4 font-semibold hover:bg-idle-band active:translate-y-px aria-disabled:cursor-default aria-disabled:text-ink-soft"
        >
          {loading ? "Loading…" : problem === null ? "Show older" : "Try again"}
        </button>
      )}
    </main>
  );
}

function Row({ item }: { item: AnalysisSummary }) {
  return (
    <li className="border-b border-line">
      <Link
        href={`/analyses/${item.id}`}
        className="flex min-h-24 items-center gap-4 py-3 hover:bg-idle-band sm:gap-6"
      >
        <Thumbnail imageId={item.image_id} />
        <span className="flex-1">
          <span className="block text-lead font-semibold">{describeSummary(item)}</span>
          <span className="block text-small text-ink-soft">
            <time dateTime={item.created_at}>{clock.format(new Date(item.created_at))}</time>,{" "}
            {AI_NAMES[item.ai]}
          </span>
        </span>
      </Link>
    </li>
  );
}

function describeSummary({ status, object_count }: AnalysisSummary): string {
  switch (status) {
    case "queued":
    case "running":
      return "Still working";
    case "completed":
      if (object_count === 0) return "Nothing found";
      return object_count === 1 ? "1 object found" : `${object_count} objects found`;
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
  }
}

/** Empty for screen readers, because the text next to it says what matters. */
function Thumbnail({ imageId }: { imageId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    getJson(`/api/v1/images/${imageId}`, imageSchema, stop.signal).then(
      ({ thumbnail_url }) => {
        setUrl(thumbnail_url);
      },
      // The list is useful without this picture.
      () => undefined,
    );
    return () => {
      stop.abort();
    };
  }, [imageId]);

  return (
    <span className="block size-20 shrink-0 overflow-hidden rounded-control bg-idle-band">
      {url !== null && (
        // eslint-disable-next-line @next/next/no-img-element -- The Image service already made this small copy.
        <img src={url} alt="" className="size-full object-cover" />
      )}
    </span>
  );
}
