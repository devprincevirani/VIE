import { type AnswerShape, countFields, readyMadeProfileSchema } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { readyMadeProfiles } from "./index.js";

const fieldNames = (shape: AnswerShape): string[] => {
  if (shape.kind === "list") return fieldNames(shape.item);
  if (shape.kind !== "group") return [];
  return shape.fields.flatMap((field) => [field.name, ...fieldNames(field.shape)]);
};

it("has the templates in the order that people see", () => {
  expect(readyMadeProfiles.map(({ name }) => name)).toEqual([
    "Vehicle damage",
    "Shop shelf",
    "Property listing",
    "Site safety",
    "Receipt",
  ]);
  expect(new Set(readyMadeProfiles.map(({ key }) => key)).size).toBe(readyMadeProfiles.length);
});

describe.each(readyMadeProfiles)("$name", (profile) => {
  const { answer, instructions } = profile.task;

  it("can be saved as it is", () => {
    // Equal, so saving does not change a text, for example by removing a space.
    expect(readyMadeProfileSchema.parse(profile)).toEqual(profile);
    expect(profile.key).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it("is short enough for a small local model", () => {
    expect(instructions.length).toBeLessThanOrEqual(600);
    expect(countFields(answer)).toBeLessThanOrEqual(10);
  });

  it("has simple field names", () => {
    for (const name of fieldNames(answer)) expect(name).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });
});
