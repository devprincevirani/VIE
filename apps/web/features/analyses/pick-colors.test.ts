import { expect, it } from "vitest";
import { MARK_COLORS, pickColors } from "./pick-colors";

const boxAt = (x: number, y: number) => ({ x, y, width: 0.05, height: 0.05 });

it("gives every box its own color while there are enough", () => {
  const boxes = MARK_COLORS.map((_, index) => boxAt(index / 20, 0));
  expect(pickColors(boxes)).toEqual([...MARK_COLORS]);
  expect(pickColors([])).toEqual([]);
});

it("uses a color again only far away", () => {
  // Rows of boxes, more than there are colors.
  const boxes = Array.from({ length: 28 }, (_, index) =>
    boxAt((index % 7) * 0.14, Math.floor(index / 7) * 0.25),
  );
  const colors = pickColors(boxes);
  const distances = boxes.flatMap((box, index) =>
    boxes
      .slice(index + 1)
      .filter((_, later) => colors[index + 1 + later] === colors[index])
      .map((other) => Math.hypot(box.x - other.x, box.y - other.y)),
  );
  expect(new Set(colors).size).toBe(MARK_COLORS.length);
  // The next box in the row is 0.14 away, and the one below it 0.25.
  expect(Math.min(...distances)).toBeGreaterThan(0.25);
});
