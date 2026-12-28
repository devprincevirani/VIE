import { expect, it } from "vitest";
import { cutSquare } from "./object-picture";

it("cuts a square with the object in the middle", () => {
  // A photo of 200 by 100. The object is 40 by 40, so the square is 48 by 48.
  const style = cutSquare("/a.jpg", 2, { x: 0.4, y: 0.3, width: 0.2, height: 0.4 });
  const [width, height] = String(style.backgroundSize).split(" ").map(parseFloat);
  expect(width).toBeCloseTo((200 / 48) * 100);
  expect(height).toBeCloseTo((100 / 48) * 100);
  const [left, top] = String(style.backgroundPosition).split(" ").map(parseFloat);
  // From 76 of the 152 that are left over, and from 26 of 52.
  expect(left).toBeCloseTo(50);
  expect(top).toBeCloseTo(50);
});

it("stays inside the photo at its edge, and shows more around a very small object", () => {
  const style = cutSquare("/a.jpg", 1, { x: 0, y: 0.99, width: 0.01, height: 0.01 });
  expect(style.backgroundPosition).toBe("0% 100%");
  expect(parseFloat(String(style.backgroundSize))).toBeCloseTo(100 / 0.14);
});
