"use client";

import { type Analysis, analysisSchema, type Image } from "@vie/contracts";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, getJson } from "../../lib/api";
import { ButtonLink } from "../../ui/button";
import { Card, PHOTO_GRID } from "../../ui/card";
import { Badge, Notice } from "../../ui/notice";
import { EmptyState, Loading } from "../../ui/page";
import { type ComparedKind, compareObjects } from "./compare-objects";
import { formatSeconds, numberObjects, readable, secondsBetween } from "./describe-analysis";
import { getImage } from "./follow-analysis";
import { MOST_TO_COMPARE } from "./group-by-photo";

/** One result, or in words why it is not there. The image is null when the photo was deleted. */
type Loaded =
  { id: string; analysis: Analysis; image: Image | null } | { id: string; problem: string };

export function ComparePage() {
  const ids = (useSearchParams().get("ids") ?? "").split(",").map((id) => id.trim());
  const shown = [...new Set(ids.filter(Boolean))].slice(0, MOST_TO_COMPARE);
  // Another address starts from the beginning.
  return shown.length < 2 ? <NothingToCompare /> : <Comparison key={shown.join()} ids={shown} />;
}

function NothingToCompare() {
  return (
    <EmptyState text="Choose a photo with two or more results in History, and press Compare.">
      <ButtonLink tone="solid" href="/analyses">
        Open History
      </ButtonLink>
    </EmptyState>
  );
}

function Comparison({ ids }: { ids: string[] }) {
  const [results, setResults] = useState<Loaded[] | null>(null);
  const address = ids.join();
  useEffect(() => {
    const stop = new AbortController();
    void Promise.all(address.split(",").map((id) => load(id, stop.signal))).then((loaded) => {
      if (!stop.signal.aborted) setResults(loaded);
    });
    return () => {
      stop.abort();
    };
  }, [address]);

  if (results === null) return <Loading />;
  const good = results.flatMap((one) =>
    "analysis" in one && one.analysis.status === "completed" ? [one.analysis] : [],
  );
  // Another template asks for other things, so its numbers say nothing about this one.
  const isSameTemplate = new Set(good.map(({ profile }) => profile.id)).size < 2;
  const kinds = isSameTemplate ? compareObjects(good) : [];
  const names = nameResults(good);
  return (
    <>
      <p role="status" className="text-lead text-pretty">
        {summarize(good, isSameTemplate, kinds)}
      </p>
      <ul role="list" className={PHOTO_GRID}>
        {results.map((one) => (
          <li key={one.id}>
            {"analysis" in one ? <Result {...one} /> : <Notice tone="warn">{one.problem}</Notice>}
          </li>
        ))}
      </ul>
      {good.length > 1 && kinds.length > 0 && <Counts names={names} kinds={kinds} />}
    </>
  );
}

async function load(id: string, signal: AbortSignal): Promise<Loaded> {
  try {
    const path = `/api/v1/analyses/${encodeURIComponent(id)}`;
    const analysis = await getJson(path, analysisSchema, signal);
    const imageId = analysis.images[0]?.id;
    return { id, analysis, image: imageId ? await getImage(imageId, signal) : null };
  } catch (error) {
    if (!(error instanceof ApiError)) return { id, problem: "VIE did not answer." };
    // An address that is not an ID gets "invalid_request".
    const isMissing = error.code === "not_found" || error.code === "invalid_request";
    return { id, problem: isMissing ? "This result does not exist." : error.message };
  }
}

function summarize(results: Analysis[], isSameTemplate: boolean, kinds: ComparedKind[]): string {
  if (results.length < 2) return "There are not enough finished results to compare.";
  if (!isSameTemplate) {
    return "These results come from different templates, so VIE cannot compare them. Open each one to see what it says.";
  }
  if (kinds.length === 0) {
    return results.some(({ data }) => data !== null)
      ? "These answers have no objects to count. Open each one to read it."
      : "No AI found an object in this photo.";
  }
  const same = kinds.filter(({ isSame }) => isSame).length;
  const all = kinds.length === 1 ? "1 kind" : `${kinds.length} kinds`;
  return `The AIs found the same number for ${same} of ${all} of objects.`;
}

const time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

/** One AI can have looked twice. The time then says which result it is. */
function nameResults(analyses: Analysis[]): string[] {
  return analyses.map(({ ai_name, created_at }) =>
    analyses.filter((other) => other.ai_name === ai_name).length === 1
      ? ai_name
      : `${ai_name}, ${time.format(new Date(created_at))}`,
  );
}

function describeResult({ status, data, images }: Analysis): string {
  if (status !== "completed") return "This result is not finished.";
  const count = images.reduce((sum, { objects }) => sum + objects.length, 0);
  const objects = `${count} ${count === 1 ? "object" : "objects"}`;
  if (data === null) return objects;
  // The answer to a template can be complete without any object.
  return count === 0 ? "The answer is ready." : `The answer is ready, with ${objects}.`;
}

function Result({ id, analysis, image }: Extract<Loaded, { analysis: Analysis }>) {
  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <PhotoWithBoxes analysis={analysis} image={image} />
      <div className="grid flex-1 content-start gap-0.5 px-3.5 pt-3 pb-3.5">
        <h2 className="text-lead font-semibold wrap-anywhere">{analysis.ai_name}</h2>
        <p>{describeResult(analysis)}</p>
        <p className="text-small text-ink-soft wrap-anywhere">Template: {analysis.profile.name}</p>
        {analysis.finished_at !== null && (
          <p className="text-small text-ink-soft">
            Total time: {formatSeconds(secondsBetween(analysis.created_at, analysis.finished_at))}
          </p>
        )}
      </div>
      <div className="px-3.5 pb-3.5">
        <ButtonLink href={`/analyses/${id}`} className="w-full">
          Open result <span className="sr-only">of {analysis.ai_name}</span>
        </ButtonLink>
      </div>
    </Card>
  );
}

function PhotoWithBoxes({ analysis, image }: { analysis: Analysis; image: Image | null }) {
  const objects = numberObjects(analysis);
  if (!image?.display_url) {
    return (
      <p className="grid aspect-4/3 place-items-center bg-idle-band text-small text-idle-ink">
        {image === null ? "Photo deleted" : "The photo is not ready"}
      </p>
    );
  }
  return (
    <div className="relative overflow-hidden bg-idle-band">
      {/* eslint-disable-next-line @next/next/no-img-element -- The Image service already made this copy, and its link expires. */}
      <img
        src={image.display_url}
        alt={objects.length === 0 ? "The photo" : `The photo with the boxes of ${analysis.ai_name}`}
        width={image.width ?? undefined}
        height={image.height ?? undefined}
        className="block h-auto w-full"
      />
      {objects.map(({ number, color, object: { box } }) => (
        <span
          key={number}
          aria-hidden="true"
          data-small-box={number}
          className="absolute border-2 outline outline-[#000]/60"
          style={{
            borderColor: color,
            left: `${box.x * 100}%`,
            top: `${box.y * 100}%`,
            width: `${box.width * 100}%`,
            height: `${box.height * 100}%`,
          }}
        />
      ))}
    </div>
  );
}

function Counts({ names, kinds }: { names: string[]; kinds: ComparedKind[] }) {
  return (
    <Card className="overflow-hidden">
      <div
        role="region"
        aria-labelledby="counts"
        tabIndex={0}
        className="overflow-x-auto -outline-offset-3"
      >
        <table className="w-full text-left">
          <caption id="counts" className="px-4 pt-4 pb-2 text-left text-title font-bold">
            Number of each object
          </caption>
          <thead>
            <tr className="text-small text-ink-soft">
              <th scope="col" className="px-4 py-2 font-normal">
                Object
              </th>
              {names.map((name, index) => (
                <th key={index} scope="col" className="px-4 py-2 text-right font-normal">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {kinds.map(({ label, counts, isSame }) => (
              <tr key={label} className="border-t border-line">
                <th scope="row" className="px-4 py-2.5 font-semibold">
                  <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    {readable(label)}
                    {!isSame && <Badge tone="warn">Different</Badge>}
                  </span>
                </th>
                {counts.map((count, index) => (
                  <td key={index} className="px-4 py-2.5 text-right tabular-nums">
                    {count}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
