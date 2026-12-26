import type { AttributeDefinition, Box, FoundObject, TaskDefinition } from "@vie/contracts";
import { z } from "zod";

/** Models give positions from 0 to 1000. */
const SCALE = 1_000;
/** Two boxes with the same label that overlap more than this are the same object. */
const SAME_BOX = 0.8;
/** Each bracket without its end is a search through the rest of the text. */
const MAX_FAILED_SEARCHES = 100;

type Corners = [xMin: number, yMin: number, xMax: number, yMax: number];
export type BoxOrder = "x-first" | "y-first";

const numbers = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const itemSchema = z
  .looseObject({
    label: z.string(),
    bbox_2d: numbers.optional(),
    box_2d: numbers.optional(),
    bbox: numbers.optional(),
    box: numbers.optional(),
  })
  .transform((item, context) => {
    const box = item.bbox_2d ?? item.box_2d ?? item.bbox ?? item.box;
    if (box) return { label: item.label, box, fields: item };
    context.addIssue("no box");
    return z.NEVER;
  });

/**
 * Reads the objects in a model's answer, and drops what is not usable. Returns null when the answer
 * has no list of objects at all. An empty list is a real answer: the model found nothing.
 */
export function readObjects(
  text: string,
  task: TaskDefinition,
  order: BoxOrder,
): FoundObject[] | null {
  const items = findItems(text);
  if (items?.length === 0) return [];
  const read = (items ?? []).flatMap((item) => itemSchema.safeParse(item).data ?? []);
  if (read.length === 0) return null;

  const objects: FoundObject[] = [];
  for (const { label, box, fields } of read) {
    const known = findLabel(
      label,
      task.labels.map(({ name }) => name),
    );
    const place = toBox(order === "x-first" ? box : [box[1], box[0], box[3], box[2]]);
    if (!known || !place) continue;
    if (objects.some((other) => other.label === known && overlap(other.box, place) > SAME_BOX)) {
      continue;
    }
    const attributes = readAttributes(fields, task.attributes);
    objects.push({ label: known, box: place, attributes, confidence: null });
  }
  return objects;
}

/**
 * Collects the items of every list in the text. Text around the JSON is skipped. When a list was cut
 * off, its complete items are still found, because the search goes on inside it.
 */
function findItems(text: string): unknown[] | null {
  let items: unknown[] | null = null;
  let position = 0;
  let failedSearches = 0;
  while (position < text.length && failedSearches < MAX_FAILED_SEARCHES) {
    const isStart = "[{".includes(text.charAt(position));
    const value = isStart ? parseAt(text, position) : undefined;
    if (!value) {
      if (isStart) failedSearches += 1;
      position += 1;
      continue;
    }
    items = [...(items ?? []), ...toItems(value.json)];
    position = value.end;
  }
  return items;
}

/** A list, one object, or an object with the list inside it, such as {"objects": []}. */
function toItems(json: object): unknown[] {
  if (Array.isArray(json)) return json;
  if ("label" in json) return [json];
  const list: unknown = Object.values(json).find(Array.isArray);
  return Array.isArray(list) ? list : [json];
}

function parseAt(text: string, start: number): { json: object; end: number } | undefined {
  const end = findEnd(text, start);
  if (end === undefined) return undefined;
  try {
    return { json: JSON.parse(text.slice(start, end)) as object, end };
  } catch {
    return undefined;
  }
}

/** The position after the bracket that closes the one at start. */
function findEnd(text: string, start: number): number | undefined {
  let depth = 0;
  let inString = false;
  for (let index = start; index < text.length; index++) {
    const character = text.charAt(index);
    if (inString) {
      if (character === "\\") index++;
      else if (character === '"') inString = false;
    } else if (character === '"') inString = true;
    else if ("[{".includes(character)) depth++;
    else if ("]}".includes(character) && --depth === 0) return index + 1;
  }
  return undefined;
}

const simplify = (name: string): string => name.toLowerCase().replace(/[\s_-]+/g, "");

function findLabel(said: string, names: string[]): string | undefined {
  const given = simplify(said);
  const isPlural = (many: string, one: string): boolean =>
    many === `${one}s` || many === `${one}es`;
  return (
    names.find((name) => simplify(name) === given) ??
    names.find((name) => isPlural(given, simplify(name)) || isPlural(simplify(name), given))
  );
}

/** Some models put attributes next to the label, and some in their own object. */
function readAttributes(
  fields: Record<string, unknown>,
  definitions: AttributeDefinition[],
): Record<string, string> {
  const nested = z.record(z.string(), z.unknown()).safeParse(fields.attributes).data;
  const given = { ...fields, ...nested };
  return Object.fromEntries(
    definitions.flatMap(({ name, allowed_values }) => {
      const said = given[name];
      if (typeof said !== "string") return [];
      const value = allowed_values.find((allowed) => simplify(allowed) === simplify(said));
      return value ? [[name, value]] : [];
    }),
  );
}

function toBox([x1, y1, x2, y2]: Corners): Box | null {
  const limit = (value: number): number => Math.min(Math.max(value, 0), SCALE);
  const [left, right] = [limit(Math.min(x1, x2)), limit(Math.max(x1, x2))];
  const [top, bottom] = [limit(Math.min(y1, y2)), limit(Math.max(y1, y2))];
  if (right <= left || bottom <= top) return null;
  return {
    x: left / SCALE,
    y: top / SCALE,
    width: (right - left) / SCALE,
    height: (bottom - top) / SCALE,
  };
}

/** The shared area as a part of the area that both boxes cover together, from 0 to 1. */
function overlap(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) return 0;
  const shared = width * height;
  return shared / (a.width * a.height + b.width * b.height - shared);
}
