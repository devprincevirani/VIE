import type { AnswerField, AnswerShape } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { readStructure, writeExample } from "./read-structure";

const text = (hint = ""): AnswerShape => ({ kind: "text", hint });
const number = (hint = ""): AnswerShape => ({ kind: "number", hint });
const yesNo = (hint = ""): AnswerShape => ({ kind: "yes_no", hint });
const box = (hint = ""): AnswerShape => ({ kind: "box", hint });
const choice = (hint: string, ...choices: string[]): AnswerShape => ({
  kind: "choice",
  hint,
  choices,
});
const list = (item: AnswerShape): AnswerShape => ({ kind: "list", hint: "", item });
const group = (fields: Record<string, AnswerShape>): AnswerShape => ({
  kind: "group",
  hint: "",
  fields: Object.entries(fields).map(([name, shape]): AnswerField => ({ name, shape })),
});

/** The shape of one field with this value. */
const shapeOf = (value: unknown) => {
  const { shape, problem } = readStructure(JSON.stringify({ x: value }));
  if (shape?.kind !== "group") return problem;
  return shape.fields[0]?.shape;
};
const problemOf = (example: string) => readStructure(example).problem;

describe("one value", () => {
  it.each<[unknown, AnswerShape]>([
    ["", text()],
    ["Text", text()],
    ["string", text()],
    ["text: the brand", text("the brand")],
    ["What the photo shows", text("What the photo shows")],
    ["At night: what you see", text("At night: what you see")],
    ["Number of doors", text("Number of doors")],
    [12.5, number()],
    ["number", number()],
    ["Integer: how many are open", number("how many are open")],
    [true, yesNo()],
    ["boolean", yesNo()],
    ["Yes/No: is it safe", yesNo("is it safe")],
    ["box", box()],
    ["BOX: the damaged area", box("the damaged area")],
    [[0.1, 0.2, 0.3, 0.4], box()],
    [{ width: 1, height: 2, x: 3, y: 4 }, box()],
    ["low | medium|high", choice("", "low", "medium", "high")],
    ["how bad: low | medium", choice("how bad", "low", "medium")],
    ["10:30 | at: noon", choice("", "10:30", "at: noon")],
    ["only one |", choice("", "only one")],
    ["low \\| high", text("low | high")],
    [["text"], list(text())],
    [[1, 2, 3], list(number())],
  ])("reads %j", (value, shape) => {
    expect(shapeOf(value)).toEqual(shape);
  });

  it("does not take an object with other fields for a box", () => {
    expect(shapeOf({ x: 1, y: 2, width: 3, depth: 4 })).toMatchObject({ kind: "group" });
    expect(shapeOf({ x: 1, y: 2, width: 3, height: 4, unit: "text" })).toMatchObject({
      kind: "group",
    });
  });
});

describe("the whole example", () => {
  const color = group({ color: text() });

  it.each([
    ["marks of a chat", 'Here it is [1]:\n```json\n{"color": "text"}\n```\nUse {it} well.'],
    ["marks without a language", '```\n{"color": "text"}\n```'],
    ["marks that are cut off", '```json\n{"color": "text"}'],
    ["words around it", 'Answer with {"color": "text"} and nothing else.'],
    ["commas at the end", '{\n  "color": "text",\n}\n'],
  ])("accepts %s", (_, example) => {
    expect(readStructure(example)).toEqual({ shape: color, problem: null });
  });

  it("accepts a list, and fills in what the first example does not show", () => {
    const example = `[
      {"part": "text", "scratches": [], "price": null},
      {"part": 1, "scratches": ["box"], "price": 20, "is_new": true}
    ]`;
    expect(readStructure(example).shape).toEqual(
      list(group({ part: text(), scratches: list(box()), price: number(), is_new: yesNo() })),
    );
  });

  it("keeps the order and the letters of the names", () => {
    const { shape } = readStructure('{"Vehicle type": "text", "größe": 1, "b": 1, "a": 1}');
    expect(shape).toMatchObject({
      fields: [{ name: "Vehicle type" }, { name: "größe" }, { name: "b" }, { name: "a" }],
    });
  });
});

describe("a mistake", () => {
  it.each([
    ["", "Start with { and end with }, or use [ and ] for a list."],
    ['"text"', "Start with { and end with }, or use [ and ] for a list."],
    ["{}", 'Put a field inside the answer, for example {"color": "text"}.'],
    ["[]", "Put one example inside the list."],
    ['{"a": {}}', 'Put a field inside "a", for example {"color": "text"}.'],
    ['{"a": []}', 'Put one example inside the list "a".'],
    ['{"a": [null]}', 'Put one example inside the list "a".'],
    ['{"a": null}', 'Say what belongs in "a", for example "text".'],
    ['{"x": 1, "y": 1, "width": 1, "height": 1}', "Give the box a name"],
    ['{\n"a": "text"\n"b": 1}', "Line 2: a comma or a closing } is missing."],
    ['{\n"a": ["text"}', "Line 2: a comma or a closing ] is missing."],
    ['{\n"a": [{"b": 1}', "Line 2: the closing ] for this [ is missing."],
    ["{\n\na: 1}", "Line 3: put the name of the field in double quotes"],
    ['{"a" 1}', 'Line 1: put a colon : after "a".'],
    ['{\n"a": text}', "Line 2: VIE cannot read this value."],
    ['{"a": "text\n}', 'Line 1: a closing quote " is missing.'],
    ['{"a": "\\q"}', "Line 1: this text has a character that VIE cannot read."],
    ['{"a": 1,\n"a": 1}', 'Line 2: the field "a" is there twice.'],
    ['{"a": 1},\n"b": 1}', "Line 1: the answer ends here, but there is more after it."],
    ['Like this:\n```json\n{\n"a": }\n```', "Line 4: VIE cannot read this value."],
  ])("in %j is explained", (example, problem) => {
    expect(problemOf(example)).toContain(problem);
  });

  it("against the rules of VIE names the field", () => {
    expect(problemOf('{"a": 1, "parts": [{"state": "good | good"}]}')).toBe(
      '"state": A choice is there twice.',
    );
    expect(problemOf('{"state": "good | | bad"}')).toBe('"state": A choice is empty.');
    expect(problemOf(JSON.stringify({ state: `${"a".repeat(101)} | b` }))).toBe(
      '"state": Use at most 100 characters for a choice.',
    );
    expect(problemOf(JSON.stringify({ a: "a".repeat(301) }))).toBe(
      '"a": Use at most 300 characters to explain a field.',
    );
    expect(problemOf('{"": 1}')).toBe("A field needs a name.");
    expect(problemOf('{"a ": 1}')).toContain("Remove the spaces around the name");
  });

  it("about the size of the answer is explained", () => {
    const names = Array.from({ length: 61 }, (_, index) => [`field_${index}`, "text"]);
    expect(problemOf(JSON.stringify(Object.fromEntries(names)))).toBe("Use at most 60 fields.");
    expect(problemOf(`${"[".repeat(7)}1${"]".repeat(7)}`)).toBe(
      "Use at most 6 levels of groups and lists.",
    );
    expect(problemOf("[".repeat(100_000))).toBe("The answer has too many parts inside each other.");
  });
});

describe("writeExample", () => {
  it("writes an example that is easy to read", () => {
    const shape = group({
      color: text(),
      doors: number("how many"),
      damages: list(group({ severity: choice("how bad", "low", "high"), place: box() })),
    });
    expect(writeExample(shape)).toBe(`{
  "color": "text",
  "doors": "number: how many",
  "damages": [{
    "severity": "how bad: low | high",
    "place": "box"
  }]
}`);
  });

  it("gives the same shape when it is read again", () => {
    // Every kind of text that means something else when it stands alone.
    const words = ["", "a sentence", "number", "Text", "box: here", "text: number", "a | b", "|"];
    words.push(
      "a: b",
      "a:",
      ":",
      "\\",
      "a \\| b",
      "\\\\: c",
      'say "hi"\n{now}',
      "``` [x]",
      "yes/no",
    );
    const shapes = words.flatMap((hint) => [text(hint), number(hint), yesNo(hint), box(hint)]);
    const filled = words.filter((word) => word !== "");
    for (const hint of words) {
      shapes.push(choice(hint, ...filled));
      for (const word of filled) shapes.push(choice(hint, word), choice(hint, word, "other"));
    }
    for (const shape of shapes) {
      const whole = group({ inside: list(list(shape)), alone: shape });
      expect(readStructure(writeExample(whole))).toEqual({ shape: whole, problem: null });
    }
  });

  it("keeps a group that looks like a box", () => {
    const sides = group({ x: number(), y: number(), width: number(), height: number() });
    const shape = list(group({ sides, counts: list(number()) }));
    expect(readStructure(writeExample(shape)).shape).toEqual(shape);
  });
});
