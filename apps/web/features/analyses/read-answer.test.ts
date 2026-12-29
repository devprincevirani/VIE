import type { Analysis, AnalysisObject } from "@vie/contracts";
import { expect, it } from "vitest";
import { readAnswer } from "./read-answer";

const box = (x: number) => ({ x, y: 0.1, width: 0.2, height: 0.3 });

/** The name that Core gave does not count, so it is always the same here. */
function read(data: Analysis["data"], places: number[]) {
  const objects = places.map((x) => ({ label: "from core", attributes: {}, box: box(x) }));
  const images = [{ objects: objects as unknown as AnalysisObject[] }] as Analysis["images"];
  const { objects: found, ...rest } = readAnswer({ data, images });
  return {
    ...rest,
    objects: found.map(({ label, attributes, box: { x } }) => [label, x, attributes]),
  };
}

it("names the things in a list with their first text", () => {
  const data = {
    objects: [
      { label: "window", condition: "good", place: box(0.1) },
      { label: "door", condition: "worn", place: box(0.5) },
    ],
  };
  expect(read(data, [0.1, 0.5])).toEqual({
    objects: [
      ["window", 0.1, { condition: "good" }],
      ["door", 0.5, { condition: "worn" }],
    ],
    rest: null,
  });
});

it("gives every place of one entry the name and the facts of that entry", () => {
  const data = {
    room_type: "living room",
    objects: [
      { name: "console table", places: [box(0.1), box(0.5)], total_quantity: 2, width_cm: 110 },
      { name: "sofa", places: [box(0.7)], total_quantity: 1, width_cm: 220 },
    ],
  };
  expect(read(data, [0.1, 0.5, 0.7])).toEqual({
    objects: [
      ["console table", 0.1, { total_quantity: "2", width_cm: "110" }],
      ["console table", 0.5, { total_quantity: "2", width_cm: "110" }],
      ["sofa", 0.7, { total_quantity: "1", width_cm: "220" }],
    ],
    rest: { room_type: "living room" },
  });
});

it("keeps the name of a list that says what is in its boxes", () => {
  const data = { walls: [{ name: "left wall", color: "blue", cracks: [box(0.1), box(0.5)] }] };
  expect(read(data, [0.1, 0.5])).toEqual({
    objects: [
      ["cracks", 0.1, {}],
      ["cracks", 0.5, {}],
    ],
    rest: { walls: [{ name: "left wall", color: "blue" }] },
  });
});

it("names a group with its field, so walls are not called plaster", () => {
  const data = {
    room_type: "kitchen",
    walls: { material: "plaster", damage: null, place: box(0.1) },
    cabinets: { material: null, place: null },
    sink: box(0.5),
  };
  expect(read(data, [0.1, 0.5])).toEqual({
    objects: [
      ["walls", 0.1, { material: "plaster" }],
      ["sink", 0.5, {}],
    ],
    rest: { room_type: "kitchen", cabinets: null },
  });
});

it("names things with the list when their place comes first", () => {
  const data = {
    people: [{ place: box(0.1), helmet: "yellow", vest: "none" }],
    dangers: [{ place: box(0.5), kind: "loose_cable", risk: "high" }],
    summary: "One person works.",
  };
  expect(read(data, [0.1, 0.5])).toEqual({
    objects: [
      ["people", 0.1, { helmet: "yellow", vest: "none" }],
      ["loose_cable", 0.5, { risk: "high" }],
    ],
    rest: { summary: "One person works." },
  });
});

it("keeps two things with equal boxes apart", () => {
  const data = [
    { part: "hood", place: box(0.5) },
    { part: "door", place: box(0.5) },
  ];
  expect(read(data, [0.5, 0.5]).objects.map(([name]) => name)).toEqual(["hood", "door"]);
});

it("loses nothing: values deep inside, things without a place, and other groups", () => {
  const data = {
    cars: [
      { name: "van", place: box(0.1), paint: { color: "red", is_new: false }, marks: ["a", "b"] },
      { name: "bus", place: null },
    ],
    store: { city: "Lyon" },
    warnings: [],
  };
  expect(read(data, [0.1])).toEqual({
    objects: [["van", 0.1, { "paint.color": "red", "paint.is_new": "false", marks: "a, b" }]],
    rest: { warnings: [], cars: [{ name: "bus", place: null }], store: { city: "Lyon" } },
  });
  expect(Object.keys(read(data, [0.1]).rest ?? {})[0]).toBe("warnings");
});

it("finds boxes in groups that have a box themselves", () => {
  const data = { rooms: [{ name: "hall", place: box(0.1), lamps: [box(0.5), box(0.7)] }] };
  expect(read(data, [0.1, 0.5, 0.7]).objects).toEqual([
    ["hall", 0.1, {}],
    ["lamps", 0.5, {}],
    ["lamps", 0.7, {}],
  ]);
});

it("uses the first text about the whole photo only for a box without its own name", () => {
  expect(read({ type: "car", place: box(0.1) }, [0.1]).objects).toEqual([["car", 0.1, {}]]);
  expect(read({ summary: "A car.", plate: box(0.1) }, [0.1]).objects).toEqual([["plate", 0.1, {}]]);
});

it("does not take other numbers for a box, and keeps an object without a match", () => {
  const data = { size: { ...box(0.5), depth: 1 } };
  expect(read(data, [0.5])).toEqual({
    objects: [["from core", 0.5, {}]],
    rest: data,
  });
});
