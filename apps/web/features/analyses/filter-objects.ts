import type { AnalysisObject } from "@vie/contracts";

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
