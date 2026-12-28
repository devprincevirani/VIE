import { expect, it } from "vitest";
import { fitScale, toScene, toScreen, type View } from "./view-in-3d";

const view: View = { turn: { x: 14, y: -32 }, eye: 1504, scale: 0.8, shift: 40 };

it("finds the point of the scene behind a place on the screen", () => {
  for (const point of [
    { x: 0, y: 0, z: 0 },
    { x: -300, y: 120, z: 200 },
    { x: 280, y: -190, z: 60 },
  ]) {
    const found = toScene(toScreen(point, view), point.z, view);
    expect(found.x).toBeCloseTo(point.x);
    expect(found.y).toBeCloseTo(point.y);
  }
});

it("shows what is nearer larger, and what is not turned at its own place", () => {
  const ahead: View = { turn: { x: 0, y: 0 }, eye: 1000, scale: 1, shift: 0 };
  expect(toScreen({ x: 100, y: 50, z: 0 }, ahead)).toEqual({ x: 100, y: 50, size: 1 });
  expect(toScreen({ x: 100, y: 50, z: 500 }, ahead)).toEqual({ x: 200, y: 100, size: 2 });
});

it("makes the scene smaller only when a point would leave the stage", () => {
  const stage = { width: 800, height: 560 };
  const inside = { x: 100, y: 50, z: 100 };
  expect(fitScale([inside], stage, 8, view)).toBe(view.scale);

  // A tall object at the top right, one at the left, and one at the bottom.
  const points = [
    { x: 300, y: -255, z: 230 },
    { x: -340, y: 0, z: 270 },
    { x: 340, y: 255, z: 0 },
  ];
  const scale = fitScale(points, stage, 8, view);
  expect(scale).toBeLessThan(view.scale);
  const places = points.map((point) => toScreen(point, { ...view, scale }));
  const space = places.map(({ x, y }) => Math.min(400 - Math.abs(x), 280 - Math.abs(y)));
  expect(Math.min(...space)).toBeCloseTo(8);
});
