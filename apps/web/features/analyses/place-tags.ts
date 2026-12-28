import type { Box } from "@vie/contracts";

export interface Size {
  width: number;
  height: number;
}
interface Place {
  x: number;
  y: number;
}

/**
 * Finds a place for the number of each box, in pixels from the top left of the photo. A number stays
 * inside the photo, next to a small box instead of on top of it, and away from the other numbers. It
 * touches its own box, unless other numbers have taken every place there.
 */
export function placeTags(boxes: Box[], photo: Size, tags: Size[]): Place[] {
  const places = new Map<number, Place & Size>();
  // A small box has the fewest places to choose from, so it goes first.
  const smallFirst = boxes
    .map((box, index) => ({ box, index }))
    .toSorted((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);

  for (const { box, index } of smallFirst) {
    const tag = tags[index] ?? { width: 0, height: 0 };
    const taken = [...places.values()];
    let best: (Place & Size) | null = null;
    let leastCovered = Infinity;
    for (const { x, y } of possiblePlaces(box, photo, tag)) {
      const place = {
        ...tag,
        x: Math.max(0, Math.min(x, photo.width - tag.width)),
        y: Math.max(0, Math.min(y, photo.height - tag.height)),
      };
      const covered = taken.reduce((sum, other) => sum + sharedArea(place, other), 0);
      if (covered < leastCovered) {
        best = place;
        leastCovered = covered;
      }
      if (covered === 0) break;
    }
    if (best) places.set(index, best);
  }
  return boxes.map((_, index) => {
    const { x, y } = places.get(index) ?? { x: 0, y: 0 };
    return { x, y };
  });
}

/** The best place comes first. */
function possiblePlaces(box: Box, photo: Size, tag: Size): Place[] {
  const left = box.x * photo.width;
  const top = box.y * photo.height;
  const right = left + box.width * photo.width;
  const bottom = top + box.height * photo.height;

  const along = (start: number, end: number, size: number): number[] => {
    const places: number[] = [];
    for (let place = start; place + size < end; place += size) places.push(place);
    return [...places, Math.max(start, end - size)];
  };
  const columns = along(left, right, tag.width);
  const rows = along(top, bottom, tag.height);

  const inside = [
    ...columns.map((x) => ({ x, y: top })),
    ...rows.map((y) => ({ x: left, y })),
    ...columns.map((x) => ({ x, y: bottom - tag.height })),
  ];
  const outside = (steps: number) => [
    ...columns.map((x) => ({ x, y: top - tag.height * (steps + 1) })),
    ...columns.map((x) => ({ x, y: bottom + tag.height * steps })),
    ...rows.map((y) => ({ x: left - tag.width * (steps + 1), y })),
    ...rows.map((y) => ({ x: right + tag.width * steps, y })),
  ];
  const isSmall = right - left < tag.width * 3 || bottom - top < tag.height * 3;
  const touching = isSmall ? [...outside(0), ...inside] : [...inside, ...outside(0)];
  return [...touching, ...outside(1), ...outside(2), ...outside(3)];
}

function sharedArea(a: Place & Size, b: Place & Size): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width) * Math.max(0, height);
}
