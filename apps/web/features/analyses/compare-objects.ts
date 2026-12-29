import type { Analysis } from "@vie/contracts";
import { numberObjects } from "./describe-analysis";

export interface ComparedKind {
  label: string;
  /** How many each result has, in the order of the results. */
  counts: number[];
  isSame: boolean;
}

/** Every kind of object that one of the results has. The kinds with a difference come first. */
export function compareObjects(analyses: Analysis[]): ComparedKind[] {
  const found = analyses.map((analysis) =>
    numberObjects(analysis).map(({ object }) => object.label),
  );
  return [...new Set(found.flat())]
    .map((label) => {
      const counts = found.map((labels) => labels.filter((one) => one === label).length);
      return { label, counts, isSame: new Set(counts).size === 1 };
    })
    .toSorted((a, b) => Number(a.isSame) - Number(b.isSame) || a.label.localeCompare(b.label));
}
