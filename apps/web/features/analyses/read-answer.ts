import type { Analysis, AnalysisObject, AnswerData, Box } from "@vie/contracts";

export type Group = Record<string, unknown>;

export const isGroup = (value: unknown): value is Group =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export interface AnswerParts {
  /** Everything with a place on the photo, with a name and its other fields. */
  objects: AnalysisObject[];
  /** What has no place on the photo, such as the kind of room. Short fields come first. */
  rest: AnswerData | null;
}

/** Everything in it became an object, so nothing is left. */
const GONE = Symbol("gone");
const MAX_NAME = 100;
/** Says that the box belongs to the things next to it, and not what is in the box. */
const PLACE_WORDS = /^(place|box|position|location|area|region|where)$/i;
/** The same for a list of boxes. A list with another name, such as "cracks", says what is in them. */
const PLACES_WORDS = /(^|[_ ])(places|boxes|bboxes|positions|locations|areas|regions)$/i;
/** Fields that give a thing its name, also when they come after its place. */
const NAME_WORDS = /(^|[_ ])(name|label|title|part|type|kind|object|item|product)$/i;

/**
 * Turns an answer of any shape into objects for the photo and the list, and what is left over. A box
 * in the answer does not say which object it is, so equal numbers connect the two.
 */
export function readAnswer({ data, images }: Pick<Analysis, "data" | "images">): AnswerParts {
  const found = images.flatMap((image) => image.objects);
  // In the order of the answer. So two things with equal boxes each keep their own object.
  const left = [...found];
  const objects: AnalysisObject[] = [];

  const hasPlace = (value: unknown) => found.some(({ box }) => isSameBox(box, value));
  /** Two equal armchairs can be one entry, with a box for each of them. */
  const isListOfPlaces = (field: string, value: unknown) =>
    PLACES_WORDS.test(field) && Array.isArray(value) && value.length > 0 && value.every(hasPlace);
  const hasPlaceInside = (value: unknown): boolean =>
    hasPlace(value) ||
    (Array.isArray(value)
      ? value.some(hasPlaceInside)
      : isGroup(value) && Object.values(value).some(hasPlaceInside));
  const add = (box: unknown, name: string, attributes: Record<string, string>) => {
    const index = left.findIndex((object) => isSameBox(object.box, box));
    const [object] = index === -1 ? [] : left.splice(index, 1);
    if (!object) return;
    const label = Array.from(name).slice(0, MAX_NAME).join("");
    objects.push({ ...object, label, attributes });
  };

  /** Gives back what is left of it. The name is the one of the field that it is in. */
  const visit = (value: unknown, name: string, isItem = false): unknown => {
    if (hasPlace(value)) {
      add(value, name, {});
      return GONE;
    }
    if (Array.isArray(value)) {
      const rest = value.map((item) => visit(item, name, true)).filter((item) => item !== GONE);
      return value.length > 0 && rest.length === 0 ? GONE : rest;
    }
    if (!isGroup(value)) return value;

    const isRoot = value === data;
    const boxes = Object.keys(value).filter(
      (field) => hasPlace(value[field]) || isListOfPlaces(field, value[field]),
    );
    const others = Object.entries(value).filter(([, inner]) => !hasPlaceInside(inner));
    const rest: [string, unknown][] = [];
    for (const [field, inner] of Object.entries(value)) {
      if (boxes.includes(field)) {
        const title = boxes.length === 1 ? findTitle(value, field, { isItem, isRoot }) : null;
        const ownName = isRoot || boxes.length > 1 ? field : name;
        // Fields next to the whole answer are about the photo, not about this one thing.
        const facts = isRoot ? [] : others.filter(([other]) => other !== title);
        const label = title === null ? ownName : String(value[title]).trim();
        for (const box of Array.isArray(inner) ? inner : [inner])
          add(box, label, attributesOf(facts));
      } else {
        // The short fields next to a place are already with their object.
        const isWithObject = boxes.length > 0 && !isRoot && !hasPlaceInside(inner);
        const remains = isWithObject ? GONE : visit(inner, field);
        if (remains !== GONE) rest.push([field, remains]);
      }
    }
    return rest.length === 0 && Object.keys(value).length > 0 ? GONE : Object.fromEntries(rest);
  };

  const rest = visit(data, "object");
  objects.push(...left);
  if (Array.isArray(rest)) return { objects, rest: rest.length > 0 ? rest : null };
  if (!isGroup(rest)) return { objects, rest: null };
  const fields = Object.entries(rest).map(([name, value]): [string, unknown] => [
    name,
    isEmpty(value) && isGroup(value) ? null : value,
  ]);
  const isShort = (value: unknown) =>
    !isGroup(value) && (!Array.isArray(value) || value.length === 0);
  // After a group, a short field would look like a part of that group.
  const sorted = fields.toSorted(([, a], [, b]) => Number(isShort(b)) - Number(isShort(a)));
  return { objects, rest: sorted.length > 0 ? Object.fromEntries(sorted) : null };
}

/** The field with the name of the thing in this group, such as "part" with "front bumper". */
function findTitle(
  group: Group,
  box: string,
  { isItem, isRoot }: { isItem: boolean; isRoot: boolean },
): string | null {
  const fields = Object.keys(group);
  const title = fields.find((field) => {
    const value = group[field];
    return typeof value === "string" && value.trim() !== "";
  });
  if (title === undefined) return null;
  if (isRoot) return PLACE_WORDS.test(box) ? title : null;
  // A group in a field already has a name, such as "walls". Its text is only a fact about it.
  if (!isItem) return null;
  // People with a place first and a helmet after it are not called "yellow".
  return fields.indexOf(title) < fields.indexOf(box) || NAME_WORDS.test(title) ? title : null;
}

/** Every value as text, also the ones deeper inside. What the photo does not show is left out. */
function attributesOf(fields: [name: string, value: unknown][]): Record<string, string> {
  const attributes: Record<string, string> = {};
  const visit = (name: string, value: unknown) => {
    if (isGroup(value)) {
      for (const [field, inner] of Object.entries(value)) visit(`${name}.${field}`, inner);
    } else if (Array.isArray(value)) {
      const isPlain = !value.some((item) => isGroup(item) || Array.isArray(item));
      if (isPlain) visit(name, value.map(textOf).filter(Boolean).join(", "));
      else
        value.forEach((item, index) => {
          visit(`${name}.${index + 1}`, item);
        });
    } else if (textOf(value) !== "") attributes[name] = textOf(value);
  };
  for (const [name, value] of fields) visit(name, value);
  return attributes;
}

const textOf = (value: unknown): string =>
  typeof value === "string"
    ? value.trim()
    : typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : "";

const isEmpty = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.every(isEmpty);
  return isGroup(value) ? Object.values(value).every(isEmpty) : textOf(value) === "";
};

const isSameBox = (box: Box, value: unknown): boolean =>
  isGroup(value) &&
  Object.keys(value).length === 4 &&
  value["x"] === box.x &&
  value["y"] === box.y &&
  value["width"] === box.width &&
  value["height"] === box.height;
