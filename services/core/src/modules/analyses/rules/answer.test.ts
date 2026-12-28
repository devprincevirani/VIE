import type { AnswerField, AnswerShape } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { findObjects } from "./objects-in-answer.js";
import { orderAnswer } from "./order-answer.js";

const simple = (kind: "text" | "number" | "yes_no" | "box"): AnswerShape => ({ kind, hint: "" });
const [text, number, yesNo, box] = [
  simple("text"),
  simple("number"),
  simple("yes_no"),
  simple("box"),
];
const choice: AnswerShape = { kind: "choice", hint: "", choices: ["low", "high"] };
const list = (item: AnswerShape): AnswerShape => ({ kind: "list", hint: "", item });
const group = (fields: Record<string, AnswerShape>): AnswerShape => ({
  kind: "group",
  hint: "",
  fields: Object.entries(fields).map(([name, shape]): AnswerField => ({ name, shape })),
});

const place = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
const other = { x: 0.5, y: 0.5, width: 0.25, height: 0.125 };

describe("the objects in an answer", () => {
  it("get the first text of their group as label, and its other values as attributes", () => {
    const shape = group({
      summary: text,
      damages: list(group({ cost: number, place: box, how_bad: choice, part: text, new: yesNo })),
    });
    const data = {
      summary: "Two damages",
      damages: [
        { cost: 120.5, place, how_bad: "high", part: "door", new: false },
        { cost: null, place: other, how_bad: null, part: "roof", new: null },
        { cost: 0, place: null, how_bad: "low", part: "wheel", new: true },
      ],
    };
    expect(findObjects(shape, data)).toEqual([
      {
        label: "high",
        box: place,
        attributes: { cost: "120.5", part: "door", new: "false" },
        confidence: null,
      },
      { label: "roof", box: other, attributes: {}, confidence: null },
    ]);
  });

  it("get the name of the field when their group has no text", () => {
    const shape = group({
      "Front door": box,
      windows: list(box),
      count: number,
      note: text,
      inside: group({ sink: box }),
    });
    const data = {
      "Front door": place,
      windows: [other, place],
      count: 2,
      note: " ",
      inside: { sink: other },
    };
    const found = findObjects(shape, data);
    expect(found.map(({ label, attributes }) => [label, attributes])).toEqual([
      ["Front door", { count: "2" }],
      ["windows", { count: "2" }],
      ["windows", { count: "2" }],
      ["sink", {}],
    ]);
    expect(found.map((each) => each.box)).toEqual([place, other, place, other]);
  });

  it("are found when the whole answer is a list", () => {
    expect(findObjects(list(group({ name: text, box })), [{ name: "Cat", box: place }])).toEqual([
      { label: "Cat", box: place, attributes: {}, confidence: null },
    ]);
    expect(findObjects(list(box), [place])).toMatchObject([{ label: "object", box: place }]);
  });

  it("are none when nothing is visible", () => {
    const shape = group({ name: text, box, inside: group({ box }), all: list(box) });
    expect(findObjects(shape, { name: "x", box: null, inside: null, all: [] })).toEqual([]);
    expect(findObjects(list(box), [])).toEqual([]);
  });

  it("have a label of at most 100 whole characters", () => {
    const shape = group({ name: text, box });
    const [found] = findObjects(shape, { name: `${"a".repeat(99)}🚗🚗`, box: place });
    expect(found?.label).toBe(`${"a".repeat(99)}🚗`);
  });
});

describe("the order of an answer", () => {
  it("is the one of the template, on every level", () => {
    const shape = group({
      vehicle: text,
      damages: list(group({ part: text, a: group({ z: number, b: box }) })),
      id: text,
    });
    const saved = {
      id: null,
      damages: [
        { a: { b: place, z: 1 }, part: "door" },
        { a: null, part: "roof" },
      ],
      vehicle: "car",
    };
    const ordered = orderAnswer(shape, saved);
    expect(ordered).toEqual(saved);
    expect(JSON.stringify(ordered)).toBe(
      JSON.stringify({
        vehicle: "car",
        damages: [
          { part: "door", a: { z: 1, b: place } },
          { part: "roof", a: null },
        ],
        id: null,
      }),
    );
  });

  it("does not change an answer that is empty or not there yet", () => {
    expect(orderAnswer(list(text), [])).toEqual([]);
    expect(orderAnswer(group({ name: text }), null)).toBeNull();
  });
});
