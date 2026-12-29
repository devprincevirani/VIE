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

export const isNumber = (value: string | undefined): boolean =>
  value !== undefined && value !== "" && Number.isFinite(Number(value));

/**
 * Every value that the objects have. The rare ones come first, because people look for those.
 * Numbers go up.
 */
export function findFilters(objects: AnalysisObject[]): (AttributeFilter & { count: number })[] {
  const names = [...new Set(objects.flatMap(({ attributes }) => Object.keys(attributes)))];
  return names.flatMap((name) => {
    const having = objects.filter(({ attributes }) => attributes[name] !== undefined);
    const goesUp = having.every(({ attributes }) => isNumber(attributes[name]));
    return [...Map.groupBy(having, ({ attributes }) => attributes[name] ?? "")]
      .map(([value, same]) => ({ name, value, count: same.length }))
      .toSorted((a, b) =>
        goesUp
          ? Number(a.value) - Number(b.value)
          : a.count - b.count || a.value.localeCompare(b.value),
      );
  });
}

const MAX_VALUES = 5;

/**
 * In a template, an attribute can also be a free text or a count. A choice for every value would
 * help nobody then, so only attributes with a few values that come back are left. A value that every
 * object has is left out too, because it would do the same as "All objects". Words such as "worn"
 * come before numbers.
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
    .toSorted(([a], [b]) => Number(isNumber(a?.value)) - Number(isNumber(b?.value)))
    .flat();
}

/**
 * The first attribute in words with a few values that differ, such as the condition. It is the one
 * that a person wants to know about all objects at once. Empty when there is none.
 */
export function findMainFilters(objects: AnalysisObject[]): ReturnType<typeof findFilters> {
  const filters = findUsefulFilters(objects).filter(({ value }) => !isNumber(value));
  const main = filters.filter(({ name }) => name === filters[0]?.name);
  return main.length > 1 ? main : [];
}

/** The value on a card: the one of the bar, or the first one in words. A number alone says too little. */
export function valueOnCard(
  attributes: AnalysisObject["attributes"],
  main: string | undefined,
): [name: string, value: string] | undefined {
  const words = Object.entries(attributes).filter(([, value]) => !isNumber(value));
  return words.find(([name]) => name === main) ?? words[0];
}

/** Objects with the same name together. A group is where its first object is. */
export const groupByName = (objects: NumberedObject[], checks: Checks): NumberedObject[][] => [
  ...Map.groupBy(objects, ({ object }) => sameNameKey(nameOf(object, checks))).values(),
];

/**
 * In the order on the page: first the groups, then everything that is there only once. So no group
 * leaves an empty place between the others.
 */
export function arrangeGroups(
  objects: NumberedObject[],
  checks: Checks,
): { groups: NumberedObject[][]; singles: NumberedObject[] } {
  const all = groupByName(objects, checks);
  return {
    groups: all.filter(({ length }) => length > 1),
    singles: all.filter(({ length }) => length === 1).flat(),
  };
}
