import type { AnalysisSummary } from "@vie/contracts";
import { useId } from "react";
import { ButtonLink } from "../../ui/button";
import { AnalysisCard } from "../analyses/analysis-card";

const SHOWN = 4;

export function LatestPhotos({ analyses }: { analyses: AnalysisSummary[] }) {
  const titleId = useId();
  if (analyses.length === 0) return null;
  return (
    <section aria-labelledby={titleId}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 pb-2">
        <h2 id={titleId} className="text-title font-bold">
          Latest photos
        </h2>
        <ButtonLink tone="quiet" href="/analyses" className="-mx-4">
          See all photos
        </ButtonLink>
      </div>
      <ul
        role="list"
        className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4"
      >
        {analyses.slice(0, SHOWN).map((analysis) => (
          <li key={analysis.id}>
            <AnalysisCard analysis={analysis} withDay />
          </li>
        ))}
      </ul>
    </section>
  );
}
