import { expect, it } from "vitest";
import { placeNames, placeTags } from "./place-tags";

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

it("puts a name next to its number only where nothing else is", () => {
  const photo = { width: 700, height: 460 };
  const box = (x: number, y: number) => ({ x, y, width: 0.1, height: 0.1 });
  // The first two are so close together that only one of them has space for a name.
  const boxes = [box(0.1, 0.5), box(0.115, 0.5), box(0.7, 0.2)];
  const buttons = [{ x: 0, y: 400, width: 200, height: 60 }];
  const numbers = placeTags(
    boxes,
    photo,
    boxes.map(() => TAG),
    buttons,
  ).map((place) => ({ ...TAG, ...place }));
  const size = { width: 120, height: TAG.height };
  const names = placeNames(
    boxes,
    photo,
    numbers,
    boxes.map(() => size),
    buttons,
  );
  expect(names[2]).not.toBeNull();
  const covers = (a: (typeof buttons)[0], b: (typeof buttons)[0]) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  names.forEach((name, index) => {
    if (!name) return;
    const area = { ...size, ...name };
    expect(area.x).toBeGreaterThanOrEqual(0);
    expect(area.x + area.width).toBeLessThanOrEqual(photo.width);
    const others = [
      ...buttons,
      ...boxes.flatMap((_, other) => {
        const place = names[other];
        return other === index ? [] : place ? [{ ...size, ...place }] : [numbers[other] ?? area];
      }),
    ];
    expect(others.filter((other) => covers(area, other))).toEqual([]);
  });
});
