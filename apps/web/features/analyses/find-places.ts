import type { Analysis, Box } from "@vie/contracts";
import type { NumberedObject } from "./describe-analysis";

/** The boxes inside an answer, each with its number on the photo. */
export type Places = ReadonlyMap<unknown, NumberedObject>;

export const isGroup = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A box in the answer does not say which object it is, so equal numbers connect the two. */
export function findPlaces({ data, images }: Analysis, objects: NumberedObject[]): Places {
  const numbered = new Map(objects.map((item) => [item.object, item]));
  // In the order of the answer. So two things with equal boxes each keep their own number.
  const left = images.flatMap((image) => image.objects);
  const places = new Map<unknown, NumberedObject>();
  const visit = (value: unknown) => {
    const index = left.findIndex(({ box }) => isSameBox(box, value));
    const [object] = index === -1 ? [] : left.splice(index, 1);
    const item = object && numbered.get(object);
    if (item) places.set(value, item);
    else if (Array.isArray(value)) value.forEach(visit);
    else if (isGroup(value)) Object.values(value).forEach(visit);
  };
  visit(data);
  return places;
}

const isSameBox = (box: Box, value: unknown): boolean =>
  isGroup(value) &&
  Object.keys(value).length === 4 &&
  value["x"] === box.x &&
  value["y"] === box.y &&
  value["width"] === box.width &&
  value["height"] === box.height;
