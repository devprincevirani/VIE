"use client";

import { analysisListSchema, type AnalysisSummary, type Image } from "@vie/contracts";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, getJson } from "../../lib/api";
import { OUTLINE_BUTTON, SOLID_BUTTON } from "./buttons";
import { AI_NAMES, isFinished } from "./describe-analysis";
import { getImage } from "./follow-analysis";

export const REFRESH_AFTER_MS = 4_000;

const clock = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

interface History {
  items: AnalysisSummary[];
  /** undefined before the first answer, null after the last page. */
  nextCursor: string | null | undefined;
  loading: boolean;
  problem: string | null;
  /** The first row that "Show older" added. The button may be gone, so this row gets the focus. */
  firstNew: number | null;
}

export function HistoryPage() {
  const [history, setHistory] = useState<History>({
    items: [],
    nextCursor: undefined,
    loading: true,
    problem: null,
    firstNew: null,
  });
  const { items, nextCursor, loading, problem, firstNew } = history;
  const list = useRef<HTMLUListElement>(null);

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
        firstNew: cursor === undefined ? null : before.items.length,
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

  useEffect(() => {
    if (firstNew !== null) list.current?.children[firstNew]?.querySelector("a")?.focus();
  }, [firstNew]);

  const isWaiting = items.some((item) => !isFinished(item));
  useEffect(() => {
    if (!isWaiting) return;
    const stop = new AbortController();
    const timer = setInterval(() => {
      if (document.hidden) return;
      getJson("/api/v1/analyses", analysisListSchema, stop.signal).then(
        (page) => {
          const newest = new Map(page.items.map((item) => [item.id, item]));
          setHistory((before) => ({
            ...before,
            items: before.items.map((item) => newest.get(item.id) ?? item),
          }));
        },
        // The next try comes soon.
        () => undefined,
      );
    }, REFRESH_AFTER_MS);
    return () => {
      clearInterval(timer);
      stop.abort();
    };
  }, [isWaiting]);

  const loadMore = () => {
    if (loading) return;
    setHistory((before) => ({ ...before, loading: true, problem: null }));
    void load(nextCursor ?? undefined);
  };

  const isEmpty = items.length === 0 && nextCursor === null;
  const canLoad = problem !== null || typeof nextCursor === "string";

  return (
    <main className="mx-auto max-w-page px-5 pt-4 pb-12 sm:px-8 sm:pt-8">
      <h1 className="text-title font-bold">History</h1>
      <p className="pt-1 pb-6 text-ink-soft">
        {isEmpty ? "No photo has been analyzed yet." : "Every analyzed photo, newest first."}
      </p>

      {items.length > 0 && (
        <ul ref={list} role="list" className="border-t border-line">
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
        <Link href="/" className={SOLID_BUTTON}>
          Analyze a photo
        </Link>
      )}
      {canLoad && (
        <button
          type="button"
          aria-disabled={loading}
          onClick={loadMore}
          className={`mt-6 ${OUTLINE_BUTTON}`}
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
        <Thumbnail key={String(isFinished(item))} imageId={item.image_id} />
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

function Thumbnail({ imageId }: { imageId: string }) {
  /** undefined until it is known, null when the photo was deleted. */
  const [image, setImage] = useState<Image | null>();
  useEffect(() => {
    const stop = new AbortController();
    getImage(imageId, stop.signal).then(
      setImage,
      // The list is useful without this picture.
      () => undefined,
    );
    return () => {
      stop.abort();
    };
  }, [imageId]);

  return (
    <span className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-control bg-idle-band text-center text-small text-idle-ink">
      {image === null && "Photo deleted"}
      {image?.thumbnail_url && (
        // eslint-disable-next-line @next/next/no-img-element -- The Image service already made this small copy.
        <img src={image.thumbnail_url} alt={image.file_name} className="size-full object-cover" />
      )}
    </span>
  );
}
