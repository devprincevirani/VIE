import type { AnalysisObject } from "@vie/contracts";
import { type NumberedObject, sameNameKey } from "./describe-analysis";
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

const MAX_VALUES = 5;

/**
 * In a template, an attribute can also be a free text or a count. A button for every value would
 * help nobody then, so only attributes with a few values that come back are left. A value that every
 * object has is left out too, because that button would do the same as "All".
 */
export function findUsefulFilters(objects: AnalysisObject[]): ReturnType<typeof findFilters> {
  const byName = Map.groupBy(findFilters(objects), ({ name }) => name);
  return [...byName.values()]
    .filter(
      (values) =>
        values.length <= MAX_VALUES &&
        values[0]?.count !== objects.length &&
        (byName.size === 1 || values.some(({ count }) => count > 1)),
    )
    .flat();
}

/** Objects with the same name together. A group is where its first object is. */
export const groupByName = (objects: NumberedObject[], checks: Checks): NumberedObject[][] => [
  ...Map.groupBy(objects, ({ object }) => sameNameKey(nameOf(object, checks))).values(),
];
