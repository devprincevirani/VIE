import type { AnswerShape } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { createExtractPrompt, createExtractSchema, type ModelStyle } from "./extract.prompt.js";

const simple = (kind: "text" | "number" | "yes_no" | "box", hint = ""): AnswerShape => ({
  kind,
  hint,
});
const group = (fields: Record<string, AnswerShape>, hint = ""): AnswerShape => ({
  kind: "group",
  hint,
  fields: Object.entries(fields).map(([name, shape]) => ({ name, shape })),
});
const list = (item: AnswerShape, hint = ""): AnswerShape => ({ kind: "list", hint, item });

const answer = group({
  "Vehicle type": { kind: "choice", hint: "The main vehicle", choices: ["car", "van"] },
  year: simple("number"),
  "चालू है": simple("yes_no", "Can it\n drive"),
  damages: list(group({ part: simple("text", "Such as a door"), box: simple("box") }), "All of it"),
});
const instructions = "Look at the vehicle.\nWrite in Hindi.";
const prompt = (style: ModelStyle, shape = answer) =>
  createExtractPrompt({ type: "extract", instructions, answer: shape }, style);

describe("the instructions", () => {
  it("for a larger model explain every field and rule", () => {
    expect(prompt("large")).toBe(`Look at the vehicle.
Write in Hindi.

The answer has these fields:
- "Vehicle type": one of "car", "van". The main vehicle
- "year": a number
- "चालू है": true or false. Can it drive
- "damages": a list, and each item is an object. All of it
  - "part": text. Such as a door
  - "box": a box

Use null for a value that the photo does not show. Never guess.
A list has one item for each separate thing. Use an empty list when there is nothing to list.
Copy a choice exactly as it is written here.
A box is [xmin, ymin, xmax, ymax], with whole numbers from 0 to 1000 for the whole width and height of the photo. It fits tightly around the visible part.
Answer only with JSON in this format: {"Vehicle type": "...", "year": number, "चालू है": true or false, "damages": [{"part": "...", "box": [xmin, ymin, xmax, ymax]}]}`);
  });

  it("for the small model are short", () => {
    expect(prompt("small")).toBe(`Look at the vehicle.
Write in Hindi.

Vehicle type: one of "car", "van". The main vehicle
चालू है: Can it drive
damages: All of it
damages > part: Such as a door
Use null for what the photo does not show. Do not guess. Give one list item for each separate thing, or [] for none. Coordinates are 0 to 1000.
Answer only with JSON in this format: {"Vehicle type": "...", "year": number, "चालू है": true or false, "damages": [{"part": "...", "box": [xmin, ymin, xmax, ymax]}]}`);
  });

  it("for Gemini have y first everywhere", () => {
    expect(prompt("gemini").match(/\[ymin, xmin, ymax, xmax\]/g)).toHaveLength(2);
    expect(prompt("gemini")).not.toContain("[xmin");
  });

  it("leave out rules for what the answer does not have", () => {
    for (const style of ["small", "large", "gemini"] as const) {
      expect(prompt(style, group({ color: simple("text") }))).not.toMatch(/list|choice|box|1000/i);
    }
  });

  it("keep the hints of the whole answer and of a list in a list", () => {
    const shape = list(list(simple("text", "a word"), "a line"), "the sign");
    for (const style of ["small", "large"] as const) {
      expect(prompt(style, shape)).toContain("the sign; a line; a word");
      expect(prompt(style, shape)).toContain('{"items": [["..."]]}');
      expect(prompt(style, group({ color: simple("text") }, "One car"))).toContain(
        "About the answer: One car",
      );
    }
  });
});

describe("the schema", () => {
  const strict = (properties: Record<string, object>) => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
  const choice = { anyOf: [{ type: "string", enum: ["car", "van"] }, { type: "null" }] };

  it.each(["large", "gemini"] as const)("for %s wants every field, or null", (style) => {
    expect(createExtractSchema(answer, style)).toEqual(
      strict({
        "Vehicle type": choice,
        year: { type: ["number", "null"] },
        "चालू है": { type: ["boolean", "null"] },
        damages: {
          type: "array",
          items: strict({
            part: { type: ["string", "null"] },
            box: { type: ["array", "null"], items: { type: "integer" }, minItems: 4, maxItems: 4 },
          }),
        },
      }),
    );
  });

  it("for the small model also has limits, so that it cannot go on forever", () => {
    expect(createExtractSchema(answer, "small")).toMatchObject({
      properties: {
        "Vehicle type": choice,
        damages: {
          maxItems: 30,
          items: {
            properties: {
              part: { type: ["string", "null"], maxLength: 300 },
              box: { items: { type: "integer", minimum: 0, maximum: 1_000 } },
            },
          },
        },
      },
    });
  });

  it("puts an object around a list, and its items cannot be null", () => {
    expect(createExtractSchema(list(simple("text")), "large")).toEqual(
      strict({ items: { type: "array", items: { type: "string" } } }),
    );
  });
});
