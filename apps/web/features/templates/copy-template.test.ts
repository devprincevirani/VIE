import {
  createRecognitionProfileRequestSchema,
  extractDefinitionSchema,
  type TaskDefinition,
} from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { asExtract, copyOf, NEW_TEMPLATE, textOf } from "./copy-template";
import { BUILT_IN, CAR, CAR_TASK } from "./fake-templates";
import { readStructure } from "./read-structure";

describe("a copy of a list of objects", () => {
  it("asks for the same objects, with a place and the same choices", () => {
    expect(asExtract(BUILT_IN.task)).toEqual({
      type: "extract",
      instructions:
        "Find every object in this photo that is on this list:\n- window: A window with its frame.\n- ceiling_light",
      answer: {
        kind: "group",
        hint: "",
        fields: [
          {
            name: "objects",
            shape: {
              kind: "list",
              hint: "",
              item: {
                kind: "group",
                hint: "",
                fields: [
                  {
                    name: "label",
                    shape: { kind: "choice", hint: "", choices: ["window", "ceiling_light"] },
                  },
                  {
                    name: "condition",
                    shape: { kind: "choice", hint: "", choices: ["good", "worn"] },
                  },
                  { name: "place", shape: { kind: "box", hint: "" } },
                ],
              },
            },
          },
        ],
      },
    });
  });

  it("stays within the limits, also with the longest list", () => {
    const task: TaskDefinition = {
      type: "detect",
      labels: Array.from({ length: 100 }, (_, index) => ({
        name: `n${index}_`.padEnd(64, "x"),
        description: "d".repeat(300),
      })),
      attributes: [],
    };
    const copy = asExtract(task);
    expect(extractDefinitionSchema.safeParse(copy).success).toBe(true);
    expect(copy.instructions).toContain("n49_");
    expect(copy.instructions).not.toContain("ddd");
  });
});

describe("the text in the editor", () => {
  it("says the same as the saved template", () => {
    const text = textOf(CAR);
    expect(text.instructions).toBe(CAR_TASK.instructions);
    expect(readStructure(text.example).shape).toEqual(CAR_TASK.answer);
  });

  it("gives a copy a name that is free and not too long", () => {
    expect(copyOf(CAR, [CAR.name]).name).toBe("Car damage copy");
    expect(copyOf(CAR, ["Car damage copy", "Car damage copy 2"]).name).toBe("Car damage copy 3");
    const long = copyOf({ ...CAR, name: "x".repeat(60) }, []);
    expect(long.name.length).toBeLessThanOrEqual(60);
  });

  it("starts with an example that works", () => {
    const { shape } = readStructure(NEW_TEMPLATE.example);
    const body = { name: "Test", task: { type: "extract", instructions: "Look.", answer: shape } };
    expect(createRecognitionProfileRequestSchema.safeParse(body).success).toBe(true);
  });
});
