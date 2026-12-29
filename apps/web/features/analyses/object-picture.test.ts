import { expect, it } from "vitest";
import { cutPicture } from "./object-picture";

const read = (value: unknown) => String(value).split(" ").map(parseFloat);

it("cuts a picture with the object in the middle", () => {
  // A photo of 200 by 100. The object is 40 by 40, so the square is 46 by 46.
  const photo = { address: "/a.jpg", ratio: 2 };
  const style = cutPicture(photo, { x: 0.4, y: 0.3, width: 0.2, height: 0.4 }, 1);
  const [width, height] = read(style.backgroundSize);
  expect(width).toBeCloseTo((200 / 46) * 100);
  expect(height).toBeCloseTo((100 / 46) * 100);
  const [left, top] = read(style.backgroundPosition);
  expect(left).toBeCloseTo(50);
  expect(top).toBeCloseTo(50);
});

it("fills a wide picture, and never shows more than the photo has", () => {
  const photo = { address: "/a.jpg", ratio: 1.5 };
  // As wide as the photo, but the picture is wider than it is tall.
  const style = cutPicture(photo, { x: 0, y: 0.6, width: 1, height: 0.4 }, 3);
  expect(read(style.backgroundSize)[0]).toBeCloseTo(100);
  expect(read(style.backgroundSize)[1]).toBeCloseTo(200);
  expect(style.aspectRatio).toBe(3);
});

it("stays inside the photo at its edge, and shows more around a very small object", () => {
  const photo = { address: "/a.jpg", ratio: 1 };
  const style = cutPicture(photo, { x: 0, y: 0.99, width: 0.01, height: 0.01 }, 1);
  expect(style.backgroundPosition).toBe("0% 100%");
  expect(parseFloat(String(style.backgroundSize))).toBeCloseTo(100 / 0.16);
});
