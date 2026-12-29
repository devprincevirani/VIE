import type { AnalysisObject } from "@vie/contracts";
import { expect, it } from "vitest";
import {
  arrangeGroups,
  findFilters,
  findMainFilters,
  findUsefulFilters,
  matches,
} from "./filter-objects";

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

it("puts words before numbers, and lets numbers go up", () => {
  const counted = [
    { quantity: "10", state: "good" },
    { quantity: "2", state: "good" },
    { quantity: "2", state: "worn" },
  ].map(object);
  expect(findUsefulFilters(counted).map(({ value, count }) => [value, count])).toEqual([
    ["worn", 1],
    ["good", 2],
    ["2", 2],
    ["10", 1],
  ]);
});

it("takes the first attribute in words with different values for the bar", () => {
  const main = (all: Record<string, string>[]) =>
    findMainFilters(all.map(object)).map(({ name, value, count }) => [name, value, count]);
  expect(
    main([
      { width: "80", kind: "part", state: "good", color: "red" },
      { width: "60", kind: "part", state: "good", color: "blue" },
      { width: "60", kind: "part", state: "worn", color: "red" },
    ]),
  ).toEqual([
    ["state", "worn", 1],
    ["state", "good", 2],
  ]);
  expect(main([{ width: "80" }, { width: "60" }])).toEqual([]);
  expect(main([{ state: "good" }, { state: "good" }])).toEqual([]);
});

it("puts the groups before the objects that are there only once", () => {
  const items = ["lamp", "Coffee table", "door", "coffee_table"].map((label, index) => ({
    number: index + 1,
    color: "#fff",
    object: { ...object({}), id: String(index), label },
  }));
  const numbers = (list: typeof items) => list.map(({ number }) => number);
  const plain = arrangeGroups(items, new Map());
  expect(plain.groups.map(numbers)).toEqual([[2, 4]]);
  expect(numbers(plain.singles)).toEqual([1, 3]);
  // A better name from a person counts too.
  const renamed = arrangeGroups(items, new Map([["2", { verdict: "wrong", label: "Lamp" }]]));
  expect(renamed.groups.map(numbers)).toEqual([
    [1, 3],
    [2, 4],
  ]);
  expect(renamed.singles).toEqual([]);
});
