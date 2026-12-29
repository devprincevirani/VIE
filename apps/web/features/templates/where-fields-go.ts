import type { AnalysisObject, AnswerField, AnswerShape } from "@vie/contracts";
import { findColorAttributes } from "../analyses/colors-in-words";
import {
  certaintyIn,
  nameInWords,
  type NumberedObject,
  numberObjects,
} from "../analyses/describe-analysis";
import { findMainFilters, findUsefulFilters, valueOnCard } from "../analyses/filter-objects";
import { fieldsIn } from "./describe-template";
import { type Fate, followFields, makeSample, pathTo, type SampleResult } from "./sample-result";

export interface FieldPlace {
  /** The names as the person wrote them. Fields with the same place are together. */
  fields: string[];
  place: string;
}

/** What the page could also show, and the field that does it. */
export interface Tip {
  text: string;
  add: AnswerField | null;
}

export interface Example {
  result: SampleResult;
  /** Empty when no field is a place. */
  objects: NumberedObject[];
  places: FieldPlace[];
  tips: Tip[];
}

/** Shows an answer of this shape before there is a photo: how it looks, and what goes where. */
export function makeExample(shape: AnswerShape): Example {
  const fates = followFields(shape);
  const result = makeSample(shape, fates);
  const objects = numberObjects(result);
  const all = objects.map(({ object }) => object);
  return {
    result,
    objects,
    places: objects.length > 0 ? placesOnPage(shape, fates, all) : placesInWords(shape),
    tips: findTips(fates, all),
  };
}

/** The answer has no place on the photo, so the page is a list of names and values. */
function placesInWords(shape: AnswerShape): FieldPlace[] {
  return together(
    fieldsIn(shape).map(({ name, shape: { kind } }) => ({
      name,
      place:
        kind === "list" || kind === "group"
          ? "A title, with everything in it below"
          : "The name with its value, next to the photo",
    })),
  );
}

/** In the order of the page. */
const ORDER = ["name", "place", "attribute", "rest"] satisfies Fate["kind"][];

function placesOnPage(
  shape: AnswerShape,
  fates: ReadonlyMap<string, Fate>,
  objects: AnalysisObject[],
): FieldPlace[] {
  const describe = describeAttribute(objects);
  const visit = (inner: AnswerShape, path: string, names: string[]): Row[] => {
    if (inner.kind === "list") {
      // Inside a thing, "name" is enough. Nobody needs "objects.name".
      return visit(inner.item, path, isThing(inner.item, path, fates) ? [] : names);
    }
    if (inner.kind !== "group") {
      const fate = fates.get(path);
      if (!fate || names.length === 0) return [];
      const place = fate.kind === "attribute" ? describe(fate.key) : PLACES[fate.kind];
      return [{ name: names.join("."), place, kind: fate.kind }];
    }
    // A group such as "walls" with a place in it is a thing, and its field is the name.
    const isNamed = inner.fields.some(({ name }) => {
      const fate = fates.get(pathTo(path, name));
      return fate?.kind === "place" && name !== names.at(-1) && fate.label === names.at(-1);
    });
    const rows = inner.fields.flatMap((field) =>
      visit(field.shape, pathTo(path, field.name), [...(isNamed ? [] : names), field.name]),
    );
    if (isNamed) return [{ name: names.join("."), place: PLACES.name, kind: "name" }, ...rows];
    const [first] = rows;
    // "floor" says enough when everything in it has the same place.
    return names.length > 0 && first && rows.every(({ place }) => place === first.place)
      ? [{ ...first, name: names.join(".") }]
      : rows;
  };
  return together(
    visit(shape, "", []).toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)),
  );
}

interface Row {
  name: string;
  place: string;
  kind: Fate["kind"];
}

/** A group with a place in it. */
const isThing = (shape: AnswerShape, path: string, fates: ReadonlyMap<string, Fate>): boolean =>
  shape.kind === "group" &&
  [...fates].some(([other, { kind }]) => kind === "place" && other.startsWith(`${path}\n`));

const PLACES = {
  name: "The name of each thing, on the photo and on its card",
  place: "The marks on the photo, and the picture on each card",
  rest: "About the photo",
};

/** The page decides it from the values of all things together, so this asks the same functions. */
function describeAttribute(objects: AnalysisObject[]): (key: string) => string {
  const main = findMainFilters(objects)[0]?.name;
  const inMenu = new Set(findUsefulFilters(objects).map(({ name }) => name));
  const onCards = new Set(objects.map(({ attributes }) => valueOnCard(attributes, main)?.[0]));
  const colors = findColorAttributes(objects);
  const isShare = (key: string) =>
    objects.some(({ attributes }) => certaintyIn(key, attributes[key] ?? "") !== null);
  return (key) => {
    const place =
      key === main
        ? "The bar with buttons, each card, and the details"
        : onCards.has(key)
          ? "Each card, and the details"
          : inMenu.has(key)
            ? "The details, and the Filter menu"
            : "The details of each thing";
    if (colors.has(key)) return `${place}, with a square in its color`;
    return isShare(key) ? `${place}, as a small bar with a percentage` : place;
  };
}

function together(rows: Pick<Row, "name" | "place">[]): FieldPlace[] {
  return [...Map.groupBy(rows, ({ place }) => place)].map(([place, same]) => ({
    fields: [...new Set(same.map(({ name }) => name))],
    place,
  }));
}

const PLACE: AnswerField = { name: "place", shape: { kind: "box", hint: "" } };
const NAME: AnswerField = { name: "name", shape: { kind: "text", hint: "" } };
const SIZE: AnswerField = {
  name: "size",
  shape: { kind: "choice", hint: "", choices: ["small", "large"] },
};

function findTips(fates: ReadonlyMap<string, Fate>, objects: AnalysisObject[]): Tip[] {
  if (objects.length === 0) {
    return [
      {
        text: "No field says where something is, so the photo has no marks and there are no cards. To get them, add this to each thing in a list:",
        add: PLACE,
      },
    ];
  }
  const tips = new Map<string, Tip>();
  for (const [path, fate] of fates) {
    if (fate.kind !== "place" || !fate.isItem || fate.isNamed) continue;
    const field = path.split("\n").at(-1);
    if (fate.label !== field) {
      const text = `No text says what each thing is, so all of them are called “${nameInWords(fate.label)}”. Add this to each of them:`;
      tips.set(text, { text, add: NAME });
    } else if (fate.isListed) {
      const text = `All places in “${field}” are called “${nameInWords(field)}”. If they are places of one thing, name this field “places”. Then they get the name and the details of that thing.`;
      tips.set(text, { text, add: null });
    }
  }
  // Without the names or the details of the things, a bar is often missing only because of that.
  if (tips.size === 0 && findMainFilters(objects).length === 0) {
    const text =
      "There is no bar with buttons. It needs a field with 2 to 5 choices in each thing, for example:";
    tips.set(text, { text, add: SIZE });
  }
  return [...tips.values()];
}
