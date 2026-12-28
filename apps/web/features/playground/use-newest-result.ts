import {
  type AnalysisObject,
  analysisSchema,
  type AnalysisSummary,
  type Image,
} from "@vie/contracts";
import { useEffect, useState } from "react";
import { getJson } from "../../lib/api";
import { getImage } from "../analyses/follow-analysis";

/** The photo of the newest result may be deleted, and then an older one is a good example too. */
const TRIES = 3;

export interface Result {
  image: Image;
  objects: AnalysisObject[];
}

/** The newest analysis that found something and still has its photo, or null. It only decorates. */
export function useNewestResult(analyses: AnalysisSummary[]): Result | null {
  const [result, setResult] = useState<Result | null>(null);
  const ids = analyses
    .filter(({ status, object_count }) => status === "completed" && object_count > 0)
    .slice(0, TRIES)
    .map(({ id }) => id)
    .join(" ");

  useEffect(() => {
    if (ids === "") return;
    const stop = new AbortController();
    findResult(ids.split(" "), stop.signal).then(
      (found) => {
        if (!stop.signal.aborted) setResult(found);
      },
      // The page is useful without this picture.
      () => undefined,
    );
    return () => {
      stop.abort();
    };
  }, [ids]);

  return result;
}

async function findResult(ids: string[], signal: AbortSignal): Promise<Result | null> {
  for (const id of ids) {
    const { images } = await getJson(`/api/v1/analyses/${id}`, analysisSchema, signal);
    const [first] = images;
    const image = first ? await getImage(first.id, signal) : null;
    if (first && image?.display_url) return { image, objects: first.objects };
  }
  return null;
}
