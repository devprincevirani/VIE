import type { AnalysisObject } from "@vie/contracts";
import type { NumberedObject } from "./describe-analysis";
import { type Checks, nameOf } from "./use-checks";

/** Keeps only the objects with one value of one attribute, such as "condition" and "damaged". */
export interface AttributeFilter {
  name: string;
  value: string;
}

export const matches = ({ attributes }: AnalysisObject, filter: AttributeFilter | null): boolean =>
  filter === null || attributes[filter.name] === filter.value;

/** Every value that the objects have. The rare ones come first, because people look for those. */
export function findFilters(objects: AnalysisObject[]): (AttributeFilter & { count: number })[] {
  const names = [...new Set(objects.flatMap(({ attributes }) => Object.keys(attributes)))];
  return names.flatMap((name) => {
    const having = objects.filter(({ attributes }) => attributes[name] !== undefined);
    return [...Map.groupBy(having, ({ attributes }) => attributes[name] ?? "")]
      .map(([value, same]) => ({ name, value, count: same.length }))
      .toSorted((a, b) => a.count - b.count || a.value.localeCompare(b.value));
  });
}

/** Objects with the same name together, by the alphabet. */
export const groupByName = (objects: NumberedObject[], checks: Checks): NumberedObject[][] =>
  [...Map.groupBy(objects, ({ object }) => nameOf(object, checks))]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([, same]) => same);
