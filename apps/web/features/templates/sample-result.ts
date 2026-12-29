import type { Analysis, AnswerData, AnswerShape, Box } from "@vie/contracts";
import { readable } from "../analyses/describe-analysis";
import { readAnswer } from "../analyses/read-answer";

/** An answer with its boxes, in the same form as a real one. */
export type SampleResult = Pick<Analysis, "images"> & { data: AnswerData };

/** Where a field ends up on the page of a result. */
export type Fate =
  /** The name of a thing. With `isShared`, one name is for several places. */
  | { kind: "name"; isShared: boolean }
  /** `label` is what the page calls the thing at this place. */
  | { kind: "place"; label: string; isNamed: boolean; isItem: boolean; isListed: boolean }
  /** A value next to a thing, under this key. */
  | { kind: "attribute"; key: string }
  /** Not next to a thing, so it is about the whole photo. */
  | { kind: "rest" };

type LeafShape = Exclude<AnswerShape, { kind: "list" | "group" }>;
type ListShape = Extract<AnswerShape, { kind: "list" }>;

interface Spot {
  /** The names of all fields on the way. No name can have a line break in it. */
  path: string;
  /** null for what is directly in a list without a name. */
  name: string | null;
  /** Its number in every list around it. */
  turns: readonly number[];
  /** It is in a group that is an item of a list. */
  isItem: boolean;
  /** It is directly in a list, such as the box in ["box"]. */
  isListed: boolean;
}
const START: Spot = { path: "", name: null, turns: [], isItem: false, isListed: false };

export const pathTo = (path: string, name: string): string => `${path}\n${name}`;

function fill(
  shape: AnswerShape,
  spot: Spot,
  make: {
    count: (list: ListShape, spot: Spot) => number;
    value: (leaf: LeafShape, spot: Spot) => unknown;
  },
): unknown {
  if (shape.kind === "list") {
    return Array.from({ length: make.count(shape, spot) }, (_, turn) =>
      fill(shape.item, { ...spot, turns: [...spot.turns, turn], isListed: true }, make),
    );
  }
  if (shape.kind !== "group") return make.value(shape, spot);
  return Object.fromEntries(
    shape.fields.map(({ name, shape: inner }) => {
      const path = pathTo(spot.path, name);
      return [
        name,
        fill(inner, { ...spot, path, name, isItem: spot.isListed, isListed: false }, make),
      ];
    }),
  );
}

const toResult = (data: unknown, boxes: Box[]): SampleResult => ({
  data: data as AnswerData,
  images: [
    {
      id: "example",
      classifications: [],
      texts: [],
      objects: boxes.map((box, index) => ({
        id: `example-${index + 1}`,
        label: "object",
        attributes: {},
        box,
        outline: null,
        confidence: null,
        execution_id: "example",
      })),
    },
  ],
});

/**
 * Finds out where each field ends up, by its path. The page of a result reads an answer in which
 * every field has a value of its own, and then it is clear where that value is. So the rules are only
 * in readAnswer.
 */
export function followFields(shape: AnswerShape): ReadonlyMap<string, Fate> {
  const values = new Map<string, string>();
  const places: { spot: Spot; box: Box }[] = [];
  const data = fill(shape, START, {
    count: () => 1,
    value: ({ kind }, spot) => {
      const id = values.size + places.length + 1;
      if (kind === "box") {
        const box = { x: id / 1000, y: 0, width: 0.5, height: 0.5 };
        places.push({ spot, box });
        return box;
      }
      // Only a text can be a name, so all others are numbers here.
      const value = kind === "text" || kind === "choice" ? `value ${id}` : id;
      values.set(spot.path, String(value));
      return value;
    },
  });
  const { objects } = readAnswer(
    toResult(
      data,
      places.map(({ box }) => box),
    ),
  );
  const fates = new Map<string, Fate>();
  const labels = new Map<string, boolean>();
  const names = new Set(values.values());
  for (const { spot, box } of places) {
    const label = objects.find((object) => object.box.x === box.x)?.label ?? "";
    const isNamed = names.has(label);
    if (isNamed) labels.set(label, spot.isListed || labels.get(label) === true);
    const { isItem, isListed } = spot;
    fates.set(spot.path, { kind: "place", label, isNamed, isItem, isListed });
  }
  for (const [path, value] of values) {
    const isShared = labels.get(value);
    const key = objects
      .flatMap(({ attributes }) => Object.entries(attributes))
      .find(([, written]) => written === value)?.[0];
    fates.set(
      path,
      isShared !== undefined
        ? { kind: "name", isShared }
        : key === undefined
          ? { kind: "rest" }
          : { kind: "attribute", key },
    );
  }
  return fates;
}

/**
 * How many things are in a list, and how many of those lists are in another one. With six, a free text
 * has more values than the bar of a result takes, as in most real photos.
 */
const SIZES = [
  { things: 6, around: 2 },
  { things: 4, around: 2 },
  { things: 2, around: 2 },
  { things: 2, around: 1 },
  { things: 1, around: 1 },
] as const;
type Sizes = (typeof SIZES)[number];
const MAX_BOXES = 14;

/** Made-up values for an answer of this shape. The same shape always gets the same ones. */
export function makeSample(
  shape: AnswerShape,
  fates: ReadonlyMap<string, Fate> = followFields(shape),
): SampleResult {
  let made = fillWith(shape, fates, SIZES[0]);
  for (const sizes of SIZES.slice(1)) {
    if (made.boxes.length <= MAX_BOXES) break;
    made = fillWith(shape, fates, sizes);
  }
  const spread = spreadBoxes(made.boxes.length);
  made.boxes.forEach((box, index) => Object.assign(box, spread[index]));
  return toResult(made.data, made.boxes);
}

function fillWith(shape: AnswerShape, fates: ReadonlyMap<string, Fate>, sizes: Sizes) {
  const boxes: Box[] = [];
  /** How often each field got a value before. Outside a list, this counts all with the same name. */
  const used = new Map<string, number>();
  const data = fill(shape, START, {
    count: (list, spot) => countItems(list, spot, sizes),
    value: (leaf, { path, name, turns }) => {
      if (leaf.kind === "box") {
        const box = { x: 0, y: 0, width: 0, height: 0 };
        boxes.push(box);
        return box;
      }
      const field = turns.length > 0 ? path : (name ?? "");
      const turn = used.get(field) ?? 0;
      used.set(field, turn + 1);
      const fate = fates.get(path);
      // Two things have the same name, so the page has a group. One name for several places does that too.
      const isTwice = fate?.kind === "name" && !fate.isShared;
      return valueOf(
        leaf,
        name ?? "text",
        isTwice ? Math.max(turn - 1, 0) : turn,
        turns.length > 0 || fate?.kind === "attribute",
      );
    },
  });
  return { data, boxes };
}

const hasBox = (shape: AnswerShape): boolean =>
  shape.kind === "box" ||
  (shape.kind === "list" && hasBox(shape.item)) ||
  (shape.kind === "group" && shape.fields.some((field) => hasBox(field.shape)));

/** A list of things that has another list of things in it, such as rooms with their windows. */
const hasThingsInside = (shape: AnswerShape): boolean =>
  shape.kind === "list"
    ? shape.item.kind !== "box" && hasBox(shape.item)
    : shape.kind === "group" && shape.fields.some((field) => hasThingsInside(field.shape));

function countItems({ item }: ListShape, { turns }: Spot, { things, around }: Sizes): number {
  if (!hasBox(item)) return [3, 2][turns.length] ?? 1;
  if (item.kind !== "box") return hasThingsInside(item) ? around : things;
  // The first thing has two places, and each of the others has one.
  return turns.length === 0 ? Math.min(things, 3) : things > 4 && turns.at(-1) === 0 ? 2 : 1;
}

/** The first choice comes most often, so the parts of the bar are not equal. */
const CHOICES = [0, 1, 0, 2, 3, 4];
/** A bar has up to five values. With more choices, every thing has another one. */
const pick = (turn: number, count: number): number =>
  (count > 5 ? turn : (CHOICES[turn % CHOICES.length] ?? 0)) % count;

/** With `isOneOfMany`, each text is a different one. */
function valueOf(shape: LeafShape, name: string, turn: number, isOneOfMany: boolean) {
  switch (shape.kind) {
    case "choice":
      return shape.choices[pick(turn, shape.choices.length)] ?? "";
    case "yes_no":
      return pick(turn, 2) === 0;
    case "number":
      return numberFor(name, shape.hint, turn);
    default:
      return (
        colorFor(name, shape.hint, turn) ??
        (isOneOfMany ? `${readable(name)} ${turn + 1}` : "Example text")
      );
  }
}

const COLOR_CODES = ["#8b5e3c", "#c9c2b6", "#3f5f73", "#d8a24a", "#5d7052", "#a4544a"];
const COLOR_NAMES = ["brown", "grey", "blue", "beige", "green", "white"];

function colorFor(name: string, hint: string, turn: number): string | undefined {
  const colors = /\bhex\b|#[\da-f]{3,6}\b/i.test(hint)
    ? COLOR_CODES
    : /colou?r/i.test(name)
      ? COLOR_NAMES
      : [];
  return colors[turn % colors.length];
}

const SHARES = [0.96, 0.91, 0.88, 0.82, 0.74, 0.65];
const PERCENTS = SHARES.map((share) => Math.round(share * 100));
/** The first pattern that fits decides. The name of a field says more than its hint. */
const NUMBERS: [pattern: RegExp, values: number[]][] = [
  [/confidence|certainty|probability/i, SHARES],
  [/count|quantity|qty|pieces|how many/i, [2, 1, 1, 1, 1, 1]],
  [/height|depth/i, [75, 90, 210, 40, 130, 60]],
  [/width|length|size|[_ ](?:cm|mm|m)$/i, [120, 80, 45, 200, 60, 150]],
  [/price|cost|total|amount|sum/i, [24.9, 12.5, 8, 31.4, 19.95, 5.2]],
];
const OTHER_NUMBERS = [2, 1, 3, 5, 4, 6];

function numberFor(name: string, hint: string, turn: number): number {
  const find = (text: string) => NUMBERS.find(([pattern]) => pattern.test(text))?.[1];
  const values = /\bto 100\b|%|percent/i.test(hint)
    ? PERCENTS
    : /\b0 ?(?:to|and|-|–) ?1\b(?!\.?\d)/i.test(hint)
      ? SHARES
      : (find(name) ?? find(hint) ?? OTHER_NUMBERS);
  return values[turn % values.length] ?? 1;
}

/** The part of the picture for things. The buttons of the page lie below it. */
const AREA = { x: 0.04, y: 0.05, width: 0.92, height: 0.65 };
/** How much each thing fills of its place, so they do not look like a table. */
const FILLS = [
  [0.72, 0.78],
  [0.56, 0.86],
  [0.8, 0.6],
  [0.62, 0.72],
  [0.76, 0.84],
] as const;

/** In lines below each other. No box covers another one. */
function spreadBoxes(count: number): Box[] {
  const lines = Math.max(1, Math.round(Math.sqrt(count / 1.8)));
  return Array.from({ length: count }, (_, index) => {
    const line = Math.floor((index * lines) / count);
    const first = Math.ceil((line * count) / lines);
    const inLine = Math.ceil(((line + 1) * count) / lines) - first;
    const [wide, tall] = FILLS[index % FILLS.length] ?? FILLS[0];
    const cell = { width: AREA.width / inLine, height: AREA.height / lines };
    return {
      x: round(AREA.x + cell.width * (index - first + (1 - wide) / 2)),
      y: round(AREA.y + cell.height * (line + (1 - tall) * 0.7)),
      width: round(cell.width * wide),
      height: round(cell.height * tall),
    };
  });
}

const round = (value: number): number => Math.round(value * 10_000) / 10_000;
