"use client";

import type { AnalysisSummary } from "@vie/contracts";
import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { ButtonLink } from "../../ui/button";
import { Card, PHOTO_GRID } from "../../ui/card";
import { AnalysisCard, describeSummary, Picture, WhenAndWho } from "./analysis-card";
import { compareLink, groupByPhoto, type Photo } from "./group-by-photo";
import { usePhotos } from "./use-photos";

/** One card for each photo, with the results of all AIs that looked at it. */
export function PhotoHistory({ analyses }: { analyses: AnalysisSummary[] }) {
  const photos = usePhotos(analyses);
  const groups = groupByPhoto(analyses, photos);
  const list = useRef<HTMLUListElement>(null);
  const focused = useRef<string | null>(null);

  // A result moves to another card when VIE knows that the photo is the same. It keeps the focus.
  useLayoutEffect(() => {
    if (focused.current === null || document.activeElement !== document.body) return;
    list.current?.querySelector<HTMLElement>(`[data-item="${focused.current}"] a`)?.focus();
  }, [groups.length]);

  return (
    <ul
      ref={list}
      role="list"
      className={PHOTO_GRID}
      onFocus={({ target }) => {
        focused.current = target.closest<HTMLElement>("[data-item]")?.dataset["item"] ?? null;
      }}
      onBlur={() => {
        focused.current = null;
      }}
    >
      {groups.map((group) => {
        const [first] = group;
        if (!first) return null;
        const photo = photos.get(first.image_id);
        return group.length === 1 ? (
          <li key={first.id} data-item={first.id} tabIndex={-1}>
            <AnalysisCard analysis={first} photo={<Picture image={photo?.image} />} />
          </li>
        ) : (
          <li key={first.id}>
            <SamePhotoCard analyses={group} photo={photo} />
          </li>
        );
      })}
    </ul>
  );
}

function SamePhotoCard({
  analyses,
  photo,
}: {
  analyses: AnalysisSummary[];
  photo: Photo | undefined;
}) {
  const compare = compareLink(analyses);
  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <div className="aspect-4/3 overflow-hidden bg-idle-band *:[img]:size-full *:[img]:object-cover">
        <Picture image={photo?.image} />
      </div>
      <ul role="list" className="flex-1">
        {analyses.map((analysis) => (
          <li
            key={analysis.id}
            data-item={analysis.id}
            className="border-t border-line first:border-t-0"
          >
            <Link
              href={`/analyses/${analysis.id}`}
              className="block min-h-11 px-3.5 py-2 -outline-offset-3 transition-colors duration-150 hover:bg-idle-band"
            >
              <span className="block font-semibold">{describeSummary(analysis)}</span>{" "}
              <span className="block text-small text-ink-soft wrap-anywhere">
                <WhenAndWho analysis={analysis} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {compare !== null && (
        <div className="border-t border-line p-3">
          <ButtonLink href={compare} className="w-full">
            Compare
          </ButtonLink>
        </div>
      )}
    </Card>
  );
}
