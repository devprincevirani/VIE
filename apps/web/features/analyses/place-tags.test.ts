import { expect, it } from "vitest";
import { placeTags } from "./place-tags";

const PHONE = { width: 280, height: 187 };
const TAG = { width: 25, height: 20 };

const overlap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) < TAG.width - 0.01 && Math.abs(a.y - b.y) < TAG.height - 0.01;

it("keeps every number readable when small boxes lie on top of each other", () => {
  const boxes = Array.from({ length: 12 }, (_, index) => ({
    x: 0.45 + (index % 4) * 0.015,
    y: 0.5 + Math.floor(index / 4) * 0.02,
    width: 0.02,
    height: 0.03,
  }));
  const places = placeTags(
    boxes,
    PHONE,
    boxes.map(() => TAG),
  );

  places.forEach((place, index) => {
    expect(places.slice(index + 1).filter((other) => overlap(place, other))).toEqual([]);
    expect(place.x).toBeGreaterThanOrEqual(0);
    expect(place.x).toBeLessThanOrEqual(PHONE.width - TAG.width);
    expect(place.y).toBeGreaterThanOrEqual(0);
    expect(place.y).toBeLessThanOrEqual(PHONE.height - TAG.height);
  });
});

it("puts a number inside a big box, and beside a small one", () => {
  const big = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
  const small = { x: 0.5, y: 0.5, width: 0.05, height: 0.05 };
  const [inBig, atSmall] = placeTags([big, small], PHONE, [TAG, TAG]);
  expect(inBig).toEqual({ x: 28, y: 18.7 });
  // It ends exactly where the small box begins, so the object stays visible.
  expect(atSmall).toEqual({ x: 140, y: 93.5 - TAG.height });
});
