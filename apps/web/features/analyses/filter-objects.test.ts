import type { AnalysisObject } from "@vie/contracts";
import { expect, it } from "vitest";
import { findFilters, findUsefulFilters, matches } from "./filter-objects";

const object = (attributes: Record<string, string>): AnalysisObject => ({
  id: "0199a3c1-2222-7aaa-8bbb-000000000002",
  label: "part",
  attributes,
  box: { x: 0, y: 0, width: 1, height: 1 },
  outline: null,
  confidence: null,
  execution_id: "0199a3c1-2222-7aaa-8bbb-000000000002",
});

it("counts every value of every attribute, the rare ones first", () => {
  const objects = [
    object({ state: "worn", color: "red" }),
    object({ state: "worn" }),
    object({ state: "broken" }),
    object({}),
  ];
  expect(findFilters(objects)).toEqual([
    { name: "state", value: "broken", count: 1 },
    { name: "state", value: "worn", count: 2 },
    { name: "color", value: "red", count: 1 },
  ]);
});

it("keeps two attributes with the same value apart", () => {
  const red = object({ inside: "red", outside: "blue" });
  expect(matches(red, null)).toBe(true);
  expect(matches(red, { name: "inside", value: "red" })).toBe(true);
  expect(matches(red, { name: "outside", value: "red" })).toBe(false);
  expect(matches(object({}), { name: "inside", value: "red" })).toBe(false);
});

it("has a filter only when it helps", () => {
  const useful = (all: Record<string, string>[]) =>
    findUsefulFilters(all.map(object)).map(({ name, value }) => `${name} ${value}`);
  expect(useful([{ state: "good" }, { state: "worn" }])).toEqual(["state good", "state worn"]);
  // Every object has it, so it would do the same as "All".
  expect(useful([{ state: "good" }, { state: "good" }])).toEqual([]);
  // A text that is different for every object.
  expect(
    useful([
      { state: "good", note: "a" },
      { state: "good", note: "b" },
      { state: "worn", note: "c" },
    ]),
  ).toEqual(["state worn", "state good"]);
  expect(useful(["a", "b", "c", "d", "e", "f"].map((note) => ({ note })))).toEqual([]);
});
