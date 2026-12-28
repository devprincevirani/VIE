import type { AnswerField, AnswerShape } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { readAnswer } from "./read-answer.js";

const simple = (kind: "text" | "number" | "yes_no" | "box"): AnswerShape => ({ kind, hint: "" });
const choice = (...choices: string[]): AnswerShape => ({ kind: "choice", hint: "", choices });
const list = (item: AnswerShape): AnswerShape => ({ kind: "list", hint: "", item });
const group = (fields: Record<string, AnswerShape>): AnswerShape => ({
  kind: "group",
  hint: "",
  fields: Object.entries(fields).map(([name, shape]): AnswerField => ({ name, shape })),
});

const damage = group({
  part: simple("text"),
  "How bad": choice("Very bad", "ok"),
  place: simple("box"),
});
const car = group({
  vehicleType: simple("text"),
  doors: simple("number"),
  drives: simple("yes_no"),
  damages: list(damage),
});
const damages = list(damage);

const read = (value: unknown, shape: AnswerShape) =>
  readAnswer(typeof value === "string" ? value : JSON.stringify(value), shape, "x-first");
/** Reads one value as the only field of an answer. */
const readOne = (value: unknown, shape: AnswerShape): unknown =>
  (read({ it: value }, group({ it: shape })) as Record<string, unknown>).it;

const dent = { part: "door", "How bad": "ok", place: [100, 200, 300, 600] };
const readDent = {
  part: "door",
  "How bad": "ok",
  place: { x: 0.1, y: 0.2, width: 0.2, height: 0.4 },
};
const van = { vehicleType: "van", doors: 4, drives: true, damages: [dent] };
const readVan = { ...van, damages: [readDent] };

describe("finding the answer in the text", () => {
  const json = JSON.stringify(van);
  it.each([
    ["plain JSON", json],
    ["a code block", `\`\`\`json\n${JSON.stringify(van, null, 2)}\n\`\`\``],
    ["other text", `Here is [the answer] for {you}: ${json} I hope [it] helps.`],
    ["other JSON before it", `{"thinking": "a van"} [] ${json}`],
    ["an example that is not JSON before it", `I will use {"vehicleType": ...}. ${json}`],
    ["a list with one object", `[${json}]`],
    ["an object around it", `{"answer": ${json}}`],
    ["both around it", `[{"answer": ${json}}]`],
    ["another answer after it", `${json} {"vehicleType": "bus"}`],
  ])("works with %s", (_name, text) => {
    expect(read(text, car)).toEqual(readVan);
  });

  it.each([
    ["no JSON", "I see a van."],
    ["nothing", ""],
    ["none of the wanted fields", { color: "red", wheels: 4 }],
    ["two objects in a list", [van, van]],
    ["an empty list", []],
    ["an answer that was cut off", json.slice(0, -1)],
    ["a cut off answer with a whole part", '{"x": {"vehicleType": "van"}, "damages": [{"part'],
  ])("is not possible with %s", (_name, value) => {
    expect(read(value, car)).toBeNull();
  });

  it.each([
    ["a plain list", [dent]],
    ["a list in an object", { items: [dent] }],
    ["another name for the list", { note: "One dent.", found: [dent] }],
    ["one item without a list", dent],
  ])("works for a list with %s", (_name, value) => {
    expect(read(value, damages)).toEqual([readDent]);
  });

  it.each([[[]], [{ items: [] }], [[null]], [[{ part: null }]]])(
    "takes %j as a real answer: there is nothing",
    (value) => {
      expect(read(value, damages)).toEqual([]);
    },
  );

  it.each([[["door", "wheel"]], [{ items: [{ color: "red" }] }], [{ part_count: 3 }]])(
    "refuses %j, because it is not the list that was asked for",
    (value) => {
      expect(read(value, damages)).toBeNull();
    },
  );

  it("does not take a list inside one item for the whole list", () => {
    const rooms = list(group({ room: simple("text"), things: list(simple("text")) }));
    const kitchen = { room: "kitchen", things: ["sink"] };
    expect(read(kitchen, rooms)).toEqual([kitchen]);
    expect(read(`[${JSON.stringify(kitchen)}, {"room": "ha`, rooms)).toBeNull();
  });

  it("finds the list in the layer that VIE asked for, whatever stands next to it", () => {
    const things = list(group({ items: simple("text"), name: simple("text") }));
    const one = { items: "a", name: "b" };
    expect(read({ items: [one], extra: 1 }, things)).toEqual([one]);
    expect(read(one, things)).toEqual([one]);
    const rooms = list(group({ name: simple("text"), summary: simple("text") }));
    const answer = { summary: "one", items: [{ name: "a" }] };
    expect(read(answer, rooms)).toEqual([{ name: "a", summary: null }]);
    const boxes = list(group({ name: simple("text"), items: list(simple("text")) }));
    expect(read({ name: "empty", items: [] }, boxes)).toEqual([{ name: "empty", items: [] }]);
  });

  it("takes the last answer, not a plan, a copy of the format or a part of a sentence", () => {
    const count = group({ count: simple("number"), color: simple("text") });
    const three = { count: 3, color: null };
    expect(read('<think>Maybe {"count": 2}? No.</think>{"count": 3}', count)).toEqual(three);
    expect(read('Format: {"count": 1, "color": "..."} {"count": 3}', count)).toEqual(three);
    expect(read('{"count": 3} as {"count": null, "color": "..."}', count)).toEqual(three);
    expect(read('{"count": 2} {"count": 3', count)).toBeNull();
    expect(read('{"count": 2} {"count": 3,}', count)).toBeNull();
    const names = list(simple("text"));
    expect(read('I start with []. {"items": ["a"]} I never use [].', names)).toEqual(["a"]);
    expect(read('Maybe ["a"]? No: {"items": []}', names)).toEqual([]);
  });

  it("does not call a wrong answer an empty one", () => {
    const names = list(group({ name: simple("text") }));
    expect(read({ name: ["a", "b"] }, names)).toBeNull();
    expect(read({ items: [{ name: { first: "a" } }] }, names)).toBeNull();
    expect(read({ items: [{ name: "" }] }, names)).toEqual([]);
  });

  it("stays fast with many brackets", () => {
    const startedAt = performance.now();
    for (const text of ["[".repeat(200_000), "[a ".repeat(200_000), '{"a":'.repeat(100_000)]) {
      expect(read(text, car)).toBeNull();
    }
    expect(performance.now() - startedAt).toBeLessThan(2_000);
  });
});

describe("the structure", () => {
  it("has every field in the order of the shape, and nothing else", () => {
    const answer = read({ extra: 1, drives: "no", vehicleType: "bus" }, car);
    expect(JSON.stringify(answer)).toBe(
      '{"vehicleType":"bus","doors":null,"drives":false,"damages":[]}',
    );
  });

  it("is complete when a part is missing", () => {
    const shape = group({ a: simple("text"), b: group({ c: simple("box"), d: list(car) }) });
    const missing = { a: "x", b: { c: null, d: [] } };
    expect(read({ a: "x" }, shape)).toEqual(missing);
    expect(read({ a: "x", b: "wrong" }, shape)).toEqual(missing);
  });

  it("accepts a name in another style, but prefers the exact name", () => {
    expect(read({ "Vehicle type": "van" }, car)).toMatchObject({ vehicleType: "van" });
    expect(read({ vehicle_type: "bus", vehicleType: "van" }, car)).toMatchObject({
      vehicleType: "van",
    });
    const both = group({ "a b": simple("text"), a_b: simple("text") });
    expect(read({ a_b: "x" }, both)).toEqual({ "a b": null, a_b: "x" });
  });

  it("is safe with names that every object has", () => {
    const names = ["constructor", "toString", "hasOwnProperty", "__proto__"];
    const text = simple("text");
    const shape: AnswerShape = {
      kind: "group",
      hint: "",
      fields: [...names, "a"].map((name) => ({ name, shape: text })),
    };
    expect(JSON.stringify(read({ a: "x" }, shape))).toBe(
      '{"constructor":null,"toString":null,"hasOwnProperty":null,"__proto__":null,"a":"x"}',
    );
    expect(read({ b: "x" }, shape)).toBeNull();
    const hostile = read('{"a": "x", "__proto__": {"bad": true}}', group({ a: text }));
    expect(Object.keys(hostile ?? {})).toEqual(["a"]);
    expect(hostile).not.toHaveProperty("bad");
  });
});

describe("a value", () => {
  it.each([
    [" van ", "van"],
    ["", null],
    ["null", null],
    ["unknown", "unknown"],
    ["n/a", "n/a"],
    [12, "12"],
    [false, "false"],
    [{ a: 1 }, null],
    ["a\0b", "ab"],
    ["x".repeat(5_000), "x".repeat(2_000)],
    // The limit is in the middle of the emoji.
    [`${"x".repeat(1_999)}🚗`, "x".repeat(1_999)],
  ])("of the kind text: %j", (value, expected) => {
    expect(readOne(value, simple("text"))).toBe(expected);
  });

  it.each([
    [3.5, 3.5],
    ["3", 3],
    ["-2", -2],
    ["1,250.50", 1250.5],
    ["$ 12.90", 12.9],
    ["12.90 €", 12.9],
    ["12,5", null],
    ["3 or 4", null],
    ["many", null],
    ["", null],
    [true, null],
    ["1".repeat(400), null],
  ])("of the kind number: %j", (value, expected) => {
    expect(readOne(value, simple("number"))).toBe(expected);
  });

  it("of the kind number is never endless", () => {
    expect(read('{"it": 1e999}', group({ it: simple("number") }))).toEqual({ it: null });
  });

  it.each([
    [true, true],
    ["Yes", true],
    ["FALSE", false],
    ["no", false],
    ["maybe", null],
    [1, null],
  ])("of the kind yes_no: %j", (value, expected) => {
    expect(readOne(value, simple("yes_no"))).toBe(expected);
  });

  it.each([
    ["very_bad", "Very bad"],
    ["OK", "ok"],
    ["bad", null],
    ["", null],
    [2, "2"],
  ])("of the kind choice: %j", (value, expected) => {
    expect(readOne(value, choice("Very bad", "ok", "2"))).toBe(expected);
  });

  it.each([
    [[100, 200, 300, 600], readDent.place],
    [["100", "200", "300", "600"], readDent.place],
    [{ xmin: 100, ymin: 200, xmax: 300, ymax: 600 }, readDent.place],
    [{ y_min: 200, x_min: 100, y_max: 600, x_max: 300 }, readDent.place],
    [[100, 200, 300], null],
    [[100, 200, 100, 600], null],
    [[100, 200, 300, "right"], null],
    [{ xmin: 100 }, null],
    ["left", null],
  ])("of the kind box: %j", (value, expected) => {
    expect(readOne(value, simple("box"))).toEqual(expected);
  });

  it("of the kind box can have y first, but not when its numbers have names", () => {
    const shape = group({ a: simple("box"), b: simple("box") });
    const text = '{"a": [200, 100, 600, 300], "b": {"xmin":100,"ymin":200,"xmax":300,"ymax":600}}';
    expect(readAnswer(text, shape, "y-first")).toEqual({ a: readDent.place, b: readDent.place });
  });
});

describe("a list", () => {
  it.each([
    ["one value without a list", "red", ["red"]],
    ["nothing", null, []],
    ["empty items", ["red", null, "", "null"], ["red"]],
    ["equal texts, because two things can be the same", ["red", "red"], ["red", "red"]],
    ["too many items", Array(500).fill("red"), Array(200).fill("red")],
  ])("with %s", (_name, value, expected) => {
    expect(readOne(value, list(simple("text")))).toEqual(expected);
  });

  it("of boxes can be only one box", () => {
    expect(readOne([100, 200, 300, 600], list(simple("box")))).toEqual([readDent.place]);
  });

  it("drops items without any value, also when their parts are empty", () => {
    const shape = list(group({ a: simple("text"), b: list(simple("text")), c: car }));
    const empty = { a: null, b: [], c: { doors: null } };
    expect(readOne([empty, { a: "x" }, "wrong"], shape)).toMatchObject([{ a: "x" }]);
  });

  it("has a repeated item once, when its box is in the same place", () => {
    const near = { ...dent, place: [101, 201, 301, 601] };
    const far = { ...dent, place: [500, 200, 700, 600] };
    const other = { ...dent, part: "wheel" };
    const noBox = { ...dent, place: null };
    expect(read([dent, near, dent], damages)).toEqual([readDent]);
    expect(read([dent, far, other, noBox, noBox], damages)).toHaveLength(5);
  });

  it("finds repeated items when the box is deeper inside", () => {
    const shape = list(group({ a: simple("text"), b: list(group({ c: simple("box") })) }));
    const item = (...boxes: number[][]) => ({ a: "x", b: boxes.map((c) => ({ c })) });
    const [one, two] = [
      [0, 0, 100, 100],
      [500, 500, 900, 900],
    ];
    expect(read([item(one, two), item(one, two), item(one)], shape)).toHaveLength(2);
  });
});
