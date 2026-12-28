import type { AnswerData, AnswerField, AnswerShape, Box } from "@vie/contracts";
import { findEnd, parseAt, toBox } from "./find-json.js";
import type { BoxOrder } from "./read-objects.js";

const MAX_TEXT = 2_000;
const MAX_ITEMS = 200;
/** Two items with the same values and boxes that overlap more than this are the same thing. */
const SAME_BOX = 0.8;
/** How many layers a model may put around the answer, such as [{"answer": {}}]. */
const MAX_LAYERS = 2;

type GroupShape = Extract<AnswerShape, { kind: "group" }>;
type ListShape = Extract<AnswerShape, { kind: "list" }>;
type Fields = Record<string, unknown>;
type Value = string | number | boolean | Box | null | Value[] | { [name: string]: Value };

/**
 * Reads the answer that a person designed from the text of a model. The result is built from the
 * shape, so it has every field and nothing else. Returns null when the text has no usable answer.
 * The last answer counts, because some models write a plan or a draft first. A less complete one
 * after it does not.
 */
export function readAnswer(text: string, shape: AnswerShape, order: BoxOrder): AnswerData | null {
  let best: AnswerData | null = null;
  let bestSize = 0;
  let position = 0;
  while (position < text.length) {
    if (!startsJson(text, position)) {
      position += 1;
      continue;
    }
    // A part of a broken or cut off answer can look like a whole one, so nothing inside is used.
    const end = findEnd(text, position);
    if (end === undefined) return null;
    const json = parseAt(text, position)?.json;
    const answer = readRoot(json, shape, order);
    if (json === undefined) best = null;
    else if (answer) {
      const size = countGiven(json, shape);
      const isBetter = saysSomething(answer, json) && (size >= bestSize || isEmpty(best as Value));
      if (best === null || isBetter) [best, bestSize] = [answer, size];
    }
    position = end;
  }
  return best;
}

/** How many of the wanted fields the model answered, also with null. */
function countGiven(json: object, shape: AnswerShape): number {
  if (shape.kind !== "group") return 0;
  const given = findGroup(json, shape.fields, MAX_LAYERS) ?? {};
  const values = shape.fields.map(({ name }) => findField(given, name, shape.fields));
  return values.filter((value) => value !== undefined && !isCopied(value)).length;
}

/** False for a copy of the format, and for a "[]" in a sentence. {"items": []} is a real answer. */
const saysSomething = (answer: AnswerData, json: object): boolean =>
  !isEmpty(answer as Value) || (Array.isArray(answer) && !Array.isArray(json));

/** Tells the start of JSON from a bracket in a sentence, such as "[the list]". */
function startsJson(text: string, start: number): boolean {
  const bracket = text.charAt(start);
  if (bracket !== "{" && bracket !== "[") return false;
  const next = text.slice(start + 1, start + 100).trimStart();
  return (bracket === "{" ? /^["}]/ : /^(?:[[\]{"\d-]|true|false|null)/).test(next);
}

function readRoot(json: unknown, shape: AnswerShape, order: BoxOrder): AnswerData | null {
  if (shape.kind === "group") {
    const group = findGroup(json, shape.fields, MAX_LAYERS);
    return group && readGroup(group, shape, order);
  }
  if (shape.kind !== "list") return null;
  const given = findList(json, shape.item, order);
  if (!given) return null;
  const items = readList(given, shape, order);
  // The model said something, but nothing of the right kind. That is not the same as "nothing found".
  return items.length === 0 && !isBlank(given) ? null : items;
}

/** The object with the wanted fields. Some models put it in a list or in another object. */
function findGroup(json: unknown, fields: AnswerField[], layers: number): Fields | null {
  if (!isObject(json)) return null;
  if (!Array.isArray(json) && hasAnyField(json, fields)) return json as Fields;
  const [inside, ...others] = Object.values(json) as unknown[];
  return layers === 0 || others.length > 0 ? null : findGroup(inside, fields, layers - 1);
}

/** A plain list, a list inside an object, such as {"items": []}, or one item without its list. */
function findList(json: unknown, item: AnswerShape, order: BoxOrder): unknown[] | null {
  const fits = (value: unknown): value is unknown[] =>
    Array.isArray(value) && isListOf(toItems(value, item, order), item, order);
  if (!isObject(json) || Array.isArray(json)) return fits(json) ? json : null;
  const fields = json as Fields;
  // VIE asks for this layer. One item can also have an empty list with this name.
  const isOwnList =
    isBlank(fields.items) &&
    item.kind === "group" &&
    item.fields.some(({ name }) => name === "items");
  if (fits(fields.items) && !isOwnList) return fields.items;
  const list = Object.values(fields).find(fits);
  const isItem = item.kind === "group" && hasAnyField(fields, item.fields);
  // An item can have a list of its own. A layer around the list has nothing else in it.
  if (isItem && !(list && Object.keys(fields).length === 1)) return [fields];
  return list ?? null;
}

/** False when nothing in the list is what the person asked for: the model ignored the format. */
function isListOf(items: unknown[], item: AnswerShape, order: BoxOrder): boolean {
  if (items.length === 0) return true;
  return items.some((value) => {
    if (value === null) return true;
    if (item.kind === "list") return Array.isArray(value);
    if (item.kind === "group") return isObject(value) && hasAnyField(value, item.fields);
    return readValue(value, item, order) !== null;
  });
}

function readValue(value: unknown, shape: AnswerShape, order: BoxOrder): Value {
  switch (shape.kind) {
    case "text":
      return readText(value);
    case "number":
      return readNumber(value);
    case "yes_no":
      return readYesNo(value);
    case "choice": {
      const said = readText(value);
      if (said === null) return null;
      const { choices } = shape;
      return (
        choices.find((one) => one === said) ?? choices.find((one) => isAlike(one, said)) ?? null
      );
    }
    case "box":
      return readBox(value, order);
    case "list":
      return readList(value, shape, order);
    case "group":
      return readGroup(value, shape, order);
  }
}

/** Object.fromEntries makes a plain field of every name, also of "constructor" or "__proto__". */
function readGroup(
  value: unknown,
  { fields }: GroupShape,
  order: BoxOrder,
): { [name: string]: Value } {
  const one: unknown = Array.isArray(value) && value.length === 1 ? value[0] : value;
  const given = isObject(one) && !Array.isArray(one) ? (one as Fields) : {};
  return Object.fromEntries(
    fields.map(({ name, shape }) => [
      name,
      readValue(findField(given, name, fields), shape, order),
    ]),
  );
}

function readList(value: unknown, { item }: ListShape, order: BoxOrder): Value[] {
  const items: Value[] = [];
  for (const given of toItems(value, item, order)) {
    if (items.length === MAX_ITEMS) break;
    const read = readValue(given, item, order);
    if (read === null || (item.kind === "group" && isEmpty(read))) continue;
    // Small models repeat themselves. Two things without a box can really be the same, though.
    const isRepeated = hasBox(read, item) && items.some((other) => isSame(other, read, item));
    if (!isRepeated) items.push(read);
  }
  return items;
}

function toItems(value: unknown, item: AnswerShape, order: BoxOrder): unknown[] {
  if (value === null || value === undefined) return [];
  // One box is also a list, of 4 numbers.
  const isOneBox = item.kind === "box" && readBox(value, order) !== null;
  return Array.isArray(value) && !isOneBox ? value : [value];
}

/** Three dots are a copy of the format that VIE asked for. */
const isCopied = (value: unknown): boolean => value === "..." || value === "…";

function readText(value: unknown): string | null {
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value !== "string") return null;
  // The database refuses a zero character and half of an emoji.
  const text = value
    .trim()
    .slice(0, MAX_TEXT)
    .replaceAll("\0", "")
    .replace(/\p{Surrogate}/gu, "")
    .trim();
  return text === "" || text === "null" || isCopied(text) ? null : text;
}

/** Such as "3", "1,250.50" or "$ 12.90". Not "12,5", because that can mean two things. */
const NUMBER = /^([-+]?)\p{Sc}?\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?\p{Sc}?$/u;

function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || value.length > 40) return null;
  const [, sign = "", whole = "", rest = ""] = NUMBER.exec(value.trim()) ?? [];
  return whole ? Number(sign + whole.replaceAll(",", "") + rest) : null;
}

function readYesNo(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return null;
  const said = simplify(value);
  if (said === "yes" || said === "true") return true;
  return said === "no" || said === "false" ? false : null;
}

function readBox(value: unknown, order: BoxOrder): Box | null {
  if (!isObject(value)) return null;
  if (!Array.isArray(value)) {
    const corners = ["xmin", "ymin", "xmax", "ymax"].map((name) =>
      findField(value as Fields, name),
    );
    return readBox(corners, "x-first");
  }
  if (value.length !== 4) return null;
  const [a, b, c, d] = value.map(readNumber);
  if (a == null || b == null || c == null || d == null) return null;
  return toBox(order === "x-first" ? [a, b, c, d] : [b, a, d, c]);
}

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

const simplify = (name: string): string =>
  name
    .normalize()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");

/** The same name in another style, such as "Vehicle type" and "vehicle_type". */
function isAlike(one: string, other: string): boolean {
  const simple = simplify(one);
  return simple !== "" && simple === simplify(other);
}

/** Undefined when it is not there. A name that belongs to another wanted field is never used. */
function findField(given: Fields, name: string, wanted: AnswerField[] = []): unknown {
  if (Object.hasOwn(given, name)) return given[name];
  const key = Object.keys(given).find(
    (each) => isAlike(each, name) && !wanted.some((other) => other.name === each),
  );
  return key === undefined ? undefined : given[key];
}

const hasAnyField = (given: object, fields: AnswerField[]): boolean =>
  fields.some(({ name }) => findField(given as Fields, name, fields) !== undefined);

function isEmpty(value: Value): boolean {
  if (Array.isArray(value)) return value.length === 0;
  return value === null || (typeof value === "object" && Object.values(value).every(isEmpty));
}

/** The same for what a model gave, before it is read. */
const isBlank = (value: unknown): boolean =>
  isObject(value) ? Object.values(value).every(isBlank) : readText(value) === null;

/** The shape says what a value is, so the types below are certain. */
function hasBox(value: Value, shape: AnswerShape): boolean {
  if (value === null) return false;
  if (shape.kind === "list") return (value as Value[]).some((each) => hasBox(each, shape.item));
  if (shape.kind !== "group") return shape.kind === "box";
  const group = value as Record<string, Value>;
  return shape.fields.some((field) => hasBox(group[field.name] ?? null, field.shape));
}

function isSame(a: Value, b: Value, shape: AnswerShape): boolean {
  if (a === null || b === null) return a === b;
  if (shape.kind === "box") return overlap(a as Box, b as Box) > SAME_BOX;
  if (shape.kind === "list") {
    const [one, other] = [a as Value[], b as Value[]];
    return (
      one.length === other.length &&
      one.every((each, index) => isSame(each, other[index] ?? null, shape.item))
    );
  }
  if (shape.kind !== "group") return a === b;
  const [one, other] = [a as Record<string, Value>, b as Record<string, Value>];
  return shape.fields.every(({ name, shape: inner }) =>
    isSame(one[name] ?? null, other[name] ?? null, inner),
  );
}

/** The shared area as a part of the area that both boxes cover together, from 0 to 1. */
function overlap(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) return 0;
  const shared = width * height;
  return shared / (a.width * a.height + b.width * b.height - shared);
}
