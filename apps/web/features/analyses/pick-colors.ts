import type { Box } from "@vie/contracts";

/**
 * Bright, so black text is readable on each. The order puts colors that look alike far apart.
 * There are only ten, because a person cannot tell more apart. The numbers say which box is which.
 */
export const MARK_COLORS = [
  "#ffd60a",
  "#4d9dff",
  "#ff5a4d",
  "#5fdc3c",
  "#b18cff",
  "#ff8a1f",
  "#35d8f5",
  "#ff66c4",
  "#ffc9a3",
  "#1fb5a3",
] as const;

/**
 * A color for every box. When all colors are in use, a box gets the one that is used farthest away,
 * so boxes next to each other look different.
 */
export function pickColors(boxes: Box[]): string[] {
  const used: { color: string; box: Box }[] = [];
  for (const box of boxes) {
    const distances = MARK_COLORS.map((color) =>
      Math.min(
        ...used.filter((other) => other.color === color).map((other) => gap(box, other.box)),
      ),
    );
    const color = MARK_COLORS[distances.indexOf(Math.max(...distances))] ?? MARK_COLORS[0];
    used.push({ color, box });
  }
  return used.map(({ color }) => color);
}

/** Between the middles of two boxes, as a share of the photo. */
function gap(a: Box, b: Box): number {
  return Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);
}
