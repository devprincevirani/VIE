import { type AnswerShape, answerSchema, boxSchema, MAX_ANSWER_FIELDS } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { NEW_TEMPLATE } from "./copy-template";
import { readStructure } from "./read-structure";
import { type Example, makeExample } from "./where-fields-go";

const exampleOf = (json: string): Example => {
  const { shape, problem } = readStructure(json);
  if (!shape) throw new Error(problem);
  return makeExample(shape);
};
const namesIn = ({ objects }: Example) => objects.map(({ object }) => object.label);
/** Where one field goes. */
const placeOf = ({ places }: Example, field: string) =>
  places.find(({ fields }) => fields.includes(field))?.place;

/** One entry for each model of furniture, with a box for every piece. */
const ENTRIES_WITH_PLACES = `{
  "room_type": "kitchen | bedroom",
  "floor": { "color": "hex code of the main color", "condition": "good | worn" },
  "objects": [{
    "name": "exact name",
    "type": "fixed | movable",
    "places": ["box"],
    "total_quantity": "number: all pieces of this entry",
    "width_cm": "number",
    "color": "hex code of the main color",
    "material": "text",
    "confidence": "number: from 0 to 1"
  }]
}`;

describe("the example of a result", () => {
  it("gives every place of one entry the name and the facts of that entry", () => {
    const example = exampleOf(ENTRIES_WITH_PLACES);
    expect(namesIn(example)).toEqual([
      ...["Name 1", "Name 1", "Name 2", "Name 3"],
      ...["Name 4", "Name 5", "Name 6"],
    ]);
    const [first, second] = example.objects;
    expect(first?.object.attributes).toEqual({
      type: "fixed",
      total_quantity: "2",
      width_cm: "120",
      color: "#8b5e3c",
      material: "Material 1",
      confidence: "0.96",
    });
    expect(second?.object.attributes).toEqual(first?.object.attributes);
    expect(example.places).toEqual([
      { fields: ["name"], place: "The name of each thing, on the photo and on its card" },
      { fields: ["places"], place: "The marks on the photo, and the picture on each card" },
      { fields: ["type"], place: "The bar with buttons, each card, and the details" },
      { fields: ["total_quantity"], place: "The details, and the Filter menu" },
      { fields: ["width_cm", "material"], place: "The details of each thing" },
      { fields: ["color"], place: "The details of each thing, with a square in its color" },
      {
        fields: ["confidence"],
        place: "The details of each thing, as a small bar with a percentage",
      },
      // Everything in "floor" goes to the same place, so one name is enough.
      { fields: ["room_type", "floor"], place: "About the photo" },
    ]);
    expect(example.tips).toEqual([]);
  });

  it("has a group, because two things have the same name", () => {
    const example = makeExample(NEW_TEMPLATE.answer);
    expect(namesIn(example)).toEqual(["Name 1", "Name 1", "Name 2", "Name 3", "Name 4", "Name 5"]);
    expect(example.tips).toEqual([]);
  });

  it("has boxes on the photo that do not cover each other", () => {
    const { objects } = exampleOf(ENTRIES_WITH_PLACES);
    const boxes = objects.map(({ object }) => boxSchema.parse(object.box));
    for (const [index, a] of boxes.entries()) {
      expect(Math.min(a.width, a.height)).toBeGreaterThan(0.1);
      expect(a.x + a.width).toBeLessThan(1);
      expect(a.y + a.height).toBeLessThan(1);
      for (const b of boxes.slice(index + 1)) {
        const isBeside = a.x + a.width <= b.x || b.x + b.width <= a.x;
        const isBelow = a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(isBeside || isBelow).toBe(true);
      }
    }
  });

  it("shows an answer without any place in words", () => {
    const example = exampleOf(
      `{"shop": "text", "total": "number", "paid": true, "items": [{"name": "text", "price": 1}]}`,
    );
    expect(example.objects).toEqual([]);
    expect(example.result.data).toEqual({
      shop: "Example text",
      total: 24.9,
      paid: true,
      items: [
        { name: "Name 1", price: 24.9 },
        { name: "Name 2", price: 12.5 },
        { name: "Name 3", price: 8 },
      ],
    });
    expect(example.places).toEqual([
      { fields: ["shop", "total", "paid"], place: "The name with its value, next to the photo" },
      { fields: ["items"], place: "A title, with everything in it below" },
    ]);
    expect(example.tips).toMatchObject([{ add: { name: "place" } }]);
  });

  it("finds fields in groups and lists inside a thing", () => {
    const example = exampleOf(
      `{"things": [{"name": "text", "paint": {"color": "text", "finish": "text"}, "parts": [{"part": "text"}], "place": "box"}]}`,
    );
    expect(placeOf(example, "paint.color")).toBe(
      "Each card, and the details, with a square in its color",
    );
    expect(placeOf(example, "paint.finish")).toBe("The details of each thing");
    expect(placeOf(example, "parts")).toBe("The details of each thing");
    expect(example.objects[0]?.object.attributes).toMatchObject({
      "paint.color": "brown",
      "parts.1.part": "Part 1",
    });
  });

  it("takes the name of a group with a place as the name of a thing", () => {
    const part = `{"material": "text", "damage": "text", "condition": "good | worn", "place": "box"}`;
    const example = exampleOf(
      `{"summary": "text", "walls": ${part}, "ceiling": ${part}, "floor": ${part}, "others": [{"name": "text", "condition": "good | worn", "place": "box"}]}`,
    );
    expect(namesIn(example).slice(0, 4)).toEqual(["walls", "ceiling", "floor", "Name 1"]);
    expect(example.objects[1]?.object.attributes).toEqual({
      material: "Material 2",
      damage: "Damage 2",
      condition: "worn",
    });
    expect(example.places).toEqual([
      {
        fields: ["walls", "ceiling", "floor", "name"],
        place: "The name of each thing, on the photo and on its card",
      },
      { fields: ["place"], place: "The marks on the photo, and the picture on each card" },
      { fields: ["material", "damage"], place: "The details of each thing" },
      { fields: ["condition"], place: "The bar with buttons, each card, and the details" },
      { fields: ["summary"], place: "About the photo" },
    ]);
    expect(example.tips).toEqual([]);
  });

  it.each([
    [`["box"]`, 3],
    [`["text"]`, 0],
    [`[["box"]]`, 7],
    [`{"door": "box", "walls": {"material": "text", "place": "box"}}`, 2],
    [`[{"name": "text", "place": "box", "handle": "box"}]`, 12],
  ])("works for %s", (json, count) => {
    expect(exampleOf(json).objects).toHaveLength(count);
  });

  it("stays small for the largest answer", () => {
    const leaf = (index: number): AnswerShape => ({
      kind: "group",
      hint: "",
      fields: [
        { name: `name${index}`, shape: { kind: "text", hint: "" } },
        { name: "place", shape: { kind: "box", hint: "" } },
      ],
    });
    const lists = Array.from({ length: MAX_ANSWER_FIELDS / 3 }, (_, index) => ({
      name: `list${index}`,
      shape: { kind: "list" as const, hint: "", item: leaf(index) },
    }));
    const wide: AnswerShape = { kind: "group", hint: "", fields: lists };
    expect(answerSchema.safeParse(wide).success).toBe(true);
    expect(makeExample(wide).objects).toHaveLength(lists.length);

    let deep: AnswerShape = leaf(0);
    for (let level = 0; level < 4; level += 1) deep = { kind: "list", hint: "", item: deep };
    expect(answerSchema.safeParse(deep).success).toBe(true);
    expect(makeExample(deep).objects.length).toBeLessThan(15);
  });
});

describe("the kind of a field", () => {
  it.each([
    ["a few choices", `"good | worn | broken"`, "The bar with buttons, each card, and the details"],
    // A photo mostly has more than five of them, and a bar has no space for that.
    ["many choices", `"a | b | c | d | e | f"`, "Each card, and the details"],
    ["yes or no", `true`, "The bar with buttons, each card, and the details"],
    ["free text", `"what it is made of"`, "Each card, and the details"],
    ["a number", `"number"`, "The details of each thing"],
  ])("decides where it goes: %s", (_, value, place) => {
    const example = exampleOf(`[{"name": "text", "field": ${value}, "place": "box"}]`);
    expect(placeOf(example, "field")).toBe(place);
  });

  it("decides what the example value looks like", () => {
    const { objects } = exampleOf(`[{
      "name": "text", "colour": "text", "paint": "hex code", "height_cm": 1, "pieces": 1, "doors": 1,
      "probability": "number", "sure": "number: between 0 and 1", "certainty": "number: 0 to 100",
      "place": "box"
    }]`);
    expect(objects[0]?.object.attributes).toEqual({
      colour: "brown",
      paint: "#8b5e3c",
      height_cm: "75",
      pieces: "2",
      doors: "2",
      probability: "0.96",
      sure: "0.96",
      certainty: "96",
    });
  });
});

describe("a tip", () => {
  it("says when nothing names a thing", () => {
    const example = exampleOf(`{"damages": [{"bad": "yes/no", "place": "box"}]}`);
    expect(new Set(namesIn(example))).toEqual(new Set(["damages"]));
    expect(example.tips).toMatchObject([{ add: { name: "name" } }]);
    expect(example.tips[0]?.text).toContain("“Damages”");
  });

  it("says when a list of places becomes a name", () => {
    const example = exampleOf(`{"objects": [{"name": "text", "kind": "a | b", "spots": ["box"]}]}`);
    expect(new Set(namesIn(example))).toEqual(new Set(["spots"]));
    // "kind" is the bar as soon as that is done, so there is no tip about a bar.
    expect(example.tips).toHaveLength(1);
    expect(example.tips[0]?.text).toContain("name this field “places”");
    expect(exampleOf(`{"objects": [{"name": "text", "places": ["box"]}]}`).tips).toMatchObject([
      { add: { name: "size" } },
    ]);
  });

  it("says when there is no bar", () => {
    const example = exampleOf(`[{"name": "text", "place": "box"}]`);
    expect(example.tips).toMatchObject([{ add: { name: "size", shape: { kind: "choice" } } }]);
  });
});
