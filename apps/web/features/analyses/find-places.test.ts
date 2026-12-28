import type { Analysis } from "@vie/contracts";
import { expect, it } from "vitest";
import { numberObjects } from "./describe-analysis";
import { findPlaces } from "./find-places";

const box = (x: number) => ({ x, y: 0.1, width: 0.2, height: 0.3 });

/** Only the parts of an analysis that count here. */
function numbersIn(data: Analysis["data"], found: [label: string, x: number][]) {
  const objects = found.map(([label, x]) => ({ label, box: box(x) }));
  const analysis = { data, images: [{ objects }] } as unknown as Analysis;
  const places = findPlaces(analysis, numberObjects(analysis));
  return [...places].map(([, { number, object }]) => `${number} ${object.label}`);
}

it("finds boxes at any depth, with their numbers on the photo", () => {
  const data = { rooms: [{ name: "a", lamps: [box(0.6), null] }], door: box(0.1) };
  expect(
    numbersIn(data, [
      ["lamp", 0.6],
      ["door", 0.1],
    ]),
  ).toEqual(["1 lamp", "2 door"]);
});

it("keeps two things with equal boxes apart", () => {
  const data = [
    { part: "hood", place: box(0.5) },
    { part: "door", place: box(0.5) },
  ];
  expect(
    numbersIn(data, [
      ["hood", 0.5],
      ["door", 0.5],
    ]),
  ).toEqual(["1 hood", "2 door"]);
});

it("does not take other numbers for a box", () => {
  const data = { size: { ...box(0.5), depth: 1 }, share: box(0.7) };
  expect(numbersIn(data, [["door", 0.5]])).toEqual([]);
});
