import type { Analysis } from "@vie/contracts";

export interface ComparedKind {
  label: string;
  /** How many each result has, in the order of the results. */
  counts: number[];
  isSame: boolean;
}

/** Every kind of object that one of the results has. The kinds with a difference come first. */
export function compareObjects(analyses: Pick<Analysis, "images">[]): ComparedKind[] {
  const found = analyses.map(({ images }) =>
    images.flatMap(({ objects }) => objects.map(({ label }) => label)),
  );
  return [...new Set(found.flat())]
    .map((label) => {
      const counts = found.map((labels) => labels.filter((one) => one === label).length);
      return { label, counts, isSame: new Set(counts).size === 1 };
    })
    .toSorted((a, b) => Number(a.isSame) - Number(b.isSame) || a.label.localeCompare(b.label));
}
