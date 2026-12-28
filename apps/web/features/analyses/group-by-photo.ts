import type { AnalysisSummary, Image } from "@vie/contracts";

/** What a list knows about one photo. */
export interface Photo {
  /** null when it was deleted. */
  image: Image | null;
  /** The same for two uploads of the same photo. null while it is not known. */
  print: string | null;
}

/** More than this is hard to read next to each other. */
export const MOST_TO_COMPARE = 4;

/**
 * The results of one photo together, in the order of the list. Every upload gets a new ID, so the
 * picture itself says which uploads are the same. A name such as "image.jpg" would not.
 */
export function groupByPhoto(
  analyses: AnalysisSummary[],
  photos: ReadonlyMap<string, Photo>,
): AnalysisSummary[][] {
  const keyOf = ({ id, image_id }: AnalysisSummary) => {
    const photo = photos.get(image_id);
    return photo?.image ? (photo.print ?? image_id) : id;
  };
  return [...Map.groupBy(analyses, keyOf).values()];
}

/**
 * The page that shows these results next to each other, or null when there is nothing to compare.
 * Two templates ask for different things, so it takes the first template with two finished results.
 */
export function compareLink(analyses: AnalysisSummary[]): string | null {
  const finished = analyses.filter(({ status }) => status === "completed");
  const byTemplate = Map.groupBy(finished, ({ task, profile_name }) => `${task} ${profile_name}`);
  const same = [...byTemplate.values()].find(({ length }) => length > 1);
  if (!same) return null;
  const ids = same.slice(0, MOST_TO_COMPARE).map(({ id }) => id);
  return `/compare?ids=${ids.join(",")}`;
}

/** A short text that is the same for the same bytes. It protects nothing, so it can be simple. */
export function printOf(bytes: Uint8Array): string {
  let print = 0x811c9dc5;
  for (const byte of bytes) print = Math.imul(print ^ byte, 0x01000193);
  return `${bytes.length}-${(print >>> 0).toString(16)}`;
}
