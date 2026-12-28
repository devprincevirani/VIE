import type { AnswerShape } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { readStructure } from "./read-structure";

const text = (hint = ""): AnswerShape => ({ kind: "text", hint });
const number: AnswerShape = { kind: "number", hint: "" };
const SIDE = { type: "number" };
const BOX = { type: "object", properties: { x: SIDE, y: SIDE, width: SIDE, height: SIDE } };

const read = (schema: unknown) => readStructure(JSON.stringify(schema));
const object = (properties: unknown, more = {}) => ({ type: "object", properties, ...more });
/** What one field with this schema becomes, or why it cannot. */
const readField = (schema: unknown, more = {}) => {
  const { shape, problem } = read(object({ size: schema }, more));
  return shape?.kind === "group" ? shape.fields[0]?.shape : problem;
};

describe("a JSON Schema", () => {
  it.each<[unknown, AnswerShape]>([
    [{ type: "string", description: " the brand ", minLength: 1 }, text("the brand")],
    [{ type: "integer", minimum: 0 }, number],
    [{ type: "boolean" }, { kind: "yes_no", hint: "" }],
    [{ enum: ["low", "high"] }, { kind: "choice", hint: "", choices: ["low", "high"] }],
    [
      { type: ["string", "null"], enum: ["low", null] },
      { kind: "choice", hint: "", choices: ["low"] },
    ],
    [{ type: ["string", "null"] }, text()],
    [{ type: "number", nullable: true }, number],
    [
      { description: "outside", anyOf: [{ type: "string", description: "x" }, { type: "null" }] },
      text("outside"),
    ],
    [
      { type: "array", description: "all", items: { type: "string" } },
      { kind: "list", hint: "all", item: text() },
    ],
    [
      { ...BOX, description: "where" },
      { kind: "box", hint: "where" },
    ],
    [
      object({ x: SIDE, y: SIDE }),
      {
        kind: "group",
        hint: "",
        fields: [
          { name: "x", shape: number },
          { name: "y", shape: number },
        ],
      },
    ],
  ])("reads %j", (schema, shape) => {
    expect(readField(schema)).toEqual(shape);
  });

  it("can be a list, and can use its own parts more than once", () => {
    const schema = {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "array",
      items: { $ref: "#/$defs/a~1b" },
      $defs: {
        "a/b": object({
          from: { $ref: "#/$defs/word", description: "here" },
          to: { $ref: "#/$defs/word" },
        }),
        word: { type: "string", description: "a word" },
      },
    };
    expect(read(schema).shape).toEqual({
      kind: "list",
      hint: "",
      item: {
        kind: "group",
        hint: "",
        fields: [
          { name: "from", shape: text("here") },
          { name: "to", shape: text("a word") },
        ],
      },
    });
    const root = { $ref: "#/definitions/A", definitions: { A: object({ size: SIDE }) } };
    expect(read(root).shape).toMatchObject({ fields: [{ name: "size" }] });
  });

  it.each([
    [{ oneOf: [SIDE] }, '"size": VIE cannot use "oneOf" of a JSON Schema.'],
    [{ type: "object", patternProperties: {} }, '"size": VIE cannot use "patternProperties"'],
    [{ enum: [1, 2] }, '"size": the choices in "enum" must be texts'],
    [{ enum: [] }, '"size": the choices in "enum" must be texts'],
    [{ type: ["string", "number"] }, '"size": VIE can use only one type for a field.'],
    [{ anyOf: [SIDE, { type: "string" }] }, '"size": VIE can use "anyOf" only for one type'],
    [{ type: "array" }, '"size": say what is in this list with "items".'],
    [{ type: "object" }, '"size": name the fields of this object under "properties".'],
    [{ type: "null" }, '"size": say its "type"'],
    [{ type: "toString" }, '"size": say its "type"'],
    [true, '"size": say its "type"'],
    [{ $ref: "https://example.com/a" }, '"size": VIE cannot find "https://example.com/a"'],
    [{ type: "string", description: "a".repeat(301) }, '"size": Use at most 300 characters'],
  ])("with %j is explained", (schema, problem) => {
    expect(readField(schema)).toContain(problem);
  });

  it("without an end is explained, also when its parts only repeat very often", () => {
    const loop = { $defs: { node: object({ next: { $ref: "#/$defs/node" } }) } };
    expect(readField({ $ref: "#/$defs/node" }, loop)).toBe(
      '"next": this part contains itself, and an answer cannot do that.',
    );
    // Each part has the next one twice, so 20 parts are a million fields.
    const $defs: Record<string, unknown> = { p20: SIDE };
    for (let index = 0; index < 20; index += 1) {
      const next = { $ref: `#/$defs/p${index + 1}` };
      $defs[`p${index}`] = object({ a: next, b: next });
    }
    expect(readField({ $ref: "#/$defs/p0" }, { $defs })).toBe("Use at most 60 fields.");
  });
});

it("does not take an example with a field called type for a JSON Schema", () => {
  const names = (example: unknown) => {
    const { shape } = read(example);
    return shape?.kind === "group" ? shape.fields.map(({ name }) => name) : null;
  };
  expect(names({ type: "car | truck", properties: { color: "text" } })).toEqual([
    "type",
    "properties",
  ]);
  expect(names({ type: "object", items: ["text"] })).toEqual(["type", "items"]);
  expect(names({ type: "array", description: "text" })).toEqual(["type", "description"]);
});
