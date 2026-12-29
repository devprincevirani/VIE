import type { Box } from "@vie/contracts";

export interface Size {
  width: number;
  height: number;
}
interface Place {
  x: number;
  y: number;
}
export type Area = Place & Size;

/**
 * Finds a place for the number of each box, in pixels from the top left of the photo. A number stays
 * inside the photo, next to a small box instead of on top of it, and away from the other numbers. It
 * touches its own box, unless other numbers have taken every place there.
 */
export function placeTags(
  boxes: Box[],
  photo: Size,
  tags: Size[],
  /** Where something else lies on the photo, such as buttons. */
  occupied: Area[] = [],
): Place[] {
  const places = new Map<number, Area>();
  // A small box has the fewest places to choose from, so it goes first.
  const smallFirst = boxes
    .map((box, index) => ({ box, index }))
    .toSorted((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);

  for (const { box, index } of smallFirst) {
    const tag = tags[index] ?? { width: 0, height: 0 };
    const taken = [...occupied, ...places.values()];
    let best: Area | null = null;
    let leastCovered = Infinity;
    for (const { x, y } of possiblePlaces(box, photo, tag)) {
      const place = keepInside({ ...tag, x, y }, photo);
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

/** Between two labels, in pixels. */
const GAP = 3;

/**
 * Makes a number longer, so the name of the object is next to it. It does so only where the name has
 * a free place at its own box, so every number stays readable. Gives back null for the others.
 */
export function placeNames(
  boxes: Box[],
  photo: Size,
  /** With the places from placeTags. */
  numbers: Area[],
  names: Size[],
  occupied: Area[] = [],
): (Place | null)[] {
  const now = [...numbers];
  return boxes.map((box, index) => {
    const name = names[index];
    if (!name || name.width > photo.width) return null;
    const others = [...occupied, ...now.filter((_, other) => other !== index)];
    const place = touchingPlaces(box, photo, name)
      .map((start) => keepInside({ ...name, ...start }, photo))
      .find((area) => others.every((other) => sharedArea(area, withGap(other)) === 0));
    if (!place) return null;
    now[index] = place;
    return place;
  });
}

const withGap = ({ x, y, width, height }: Area): Area => ({
  x: x - GAP,
  y: y - GAP,
  width: width + 2 * GAP,
  height: height + 2 * GAP,
});

const keepInside = (area: Area, photo: Size): Area => ({
  ...area,
  x: Math.max(0, Math.min(area.x, photo.width - area.width)),
  y: Math.max(0, Math.min(area.y, photo.height - area.height)),
});

/** The best place comes first. */
function possiblePlaces(box: Box, photo: Size, tag: Size): Place[] {
  return [...touchingPlaces(box, photo, tag), ...[1, 2, 3].flatMap(outside(box, photo, tag))];
}

function touchingPlaces(box: Box, photo: Size, tag: Size): Place[] {
  const { left, top, right, bottom, columns, rows } = measure(box, photo, tag);
  const inside = [
    ...columns.map((x) => ({ x, y: top })),
    ...rows.map((y) => ({ x: left, y })),
    ...columns.map((x) => ({ x, y: bottom - tag.height })),
  ];
  const isSmall = right - left < tag.width * 3 || bottom - top < tag.height * 3;
  const next = outside(box, photo, tag)(0);
  return isSmall ? [...next, ...inside] : [...inside, ...next];
}

/** Next to the box. Every step is one label farther away. */
const outside =
  (box: Box, photo: Size, tag: Size) =>
  (steps: number): Place[] => {
    const { left, top, right, bottom, columns, rows } = measure(box, photo, tag);
    return [
      ...columns.map((x) => ({ x, y: top - tag.height * (steps + 1) })),
      ...columns.map((x) => ({ x, y: bottom + tag.height * steps })),
      ...rows.map((y) => ({ x: left - tag.width * (steps + 1), y })),
      ...rows.map((y) => ({ x: right + tag.width * steps, y })),
    ];
  };

/** The box in pixels, and where labels next to each other start along its sides. */
function measure(box: Box, photo: Size, tag: Size) {
  const left = box.x * photo.width;
  const top = box.y * photo.height;
  const right = left + box.width * photo.width;
  const bottom = top + box.height * photo.height;

  const along = (start: number, end: number, size: number): number[] => {
    const places: number[] = [];
    for (let place = start; place + size < end; place += size) places.push(place);
    return [...places, Math.max(start, end - size)];
  };
  return {
    left,
    top,
    right,
    bottom,
    columns: along(left, right, tag.width),
    rows: along(top, bottom, tag.height),
  };
}

function sharedArea(a: Area, b: Area): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width) * Math.max(0, height);
}
