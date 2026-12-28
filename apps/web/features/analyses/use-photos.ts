import type { AnalysisSummary } from "@vie/contracts";
import { useEffect, useEffectEvent, useState } from "react";
import { isFinished } from "./describe-analysis";
import { getImage } from "./follow-analysis";
import { type Photo, printOf } from "./group-by-photo";

/** The photos of a list by their ID. One that does not load is missing, and the list still works. */
export function usePhotos(analyses: AnalysisSummary[]): ReadonlyMap<string, Photo> {
  const [photos, setPhotos] = useState<ReadonlyMap<string, Photo>>(new Map());

  const load = useEffectEvent((signal: AbortSignal) => {
    const keep = (id: string, photo: Photo) => {
      if (!signal.aborted) setPhotos((before) => new Map(before).set(id, photo));
    };
    const loadOne = async (id: string) => {
      const image = await getImage(id, signal);
      keep(id, { image, print: null });
      if (!image?.thumbnail_url) return;
      const file = await fetch(image.thumbnail_url, { signal });
      if (file.ok) keep(id, { image, print: printOf(new Uint8Array(await file.arrayBuffer())) });
    };
    for (const id of new Set(analyses.map(({ image_id }) => image_id))) {
      const known = photos.get(id);
      if (known && (known.image === null || known.print !== null)) continue;
      loadOne(id).catch(() => undefined);
    }
  });

  // A photo gets its small copy during the analysis, so VIE asks again when that is finished.
  const state = analyses.map((one) => `${one.image_id}${isFinished(one)}`).join();
  useEffect(() => {
    const stop = new AbortController();
    load(stop.signal);
    return () => {
      stop.abort();
    };
  }, [state]);
  return photos;
}
