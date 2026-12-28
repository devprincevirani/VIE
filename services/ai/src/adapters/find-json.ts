import type { Box } from "@vie/contracts";

/** Models give positions from 0 to 1000. */
const SCALE = 1_000;

export type Corners = [xMin: number, yMin: number, xMax: number, yMax: number];

export function parseAt(text: string, start: number): { json: object; end: number } | undefined {
  const end = findEnd(text, start);
  if (end === undefined) return undefined;
  try {
    return { json: JSON.parse(text.slice(start, end)) as object, end };
  } catch {
    return undefined;
  }
}

/** The position after the bracket that closes the one at start. */
export function findEnd(text: string, start: number): number | undefined {
  let depth = 0;
  let inString = false;
  for (let index = start; index < text.length; index++) {
    const character = text.charAt(index);
    if (inString) {
      if (character === "\\") index++;
      else if (character === '"') inString = false;
    } else if (character === '"') inString = true;
    else if ("[{".includes(character)) depth++;
    else if ("]}".includes(character) && --depth === 0) return index + 1;
  }
  return undefined;
}

export function toBox([x1, y1, x2, y2]: Corners): Box | null {
  const limit = (value: number): number => Math.min(Math.max(value, 0), SCALE);
  const [left, right] = [limit(Math.min(x1, x2)), limit(Math.max(x1, x2))];
  const [top, bottom] = [limit(Math.min(y1, y2)), limit(Math.max(y1, y2))];
  if (right <= left || bottom <= top) return null;
  return {
    x: left / SCALE,
    y: top / SCALE,
    width: (right - left) / SCALE,
    height: (bottom - top) / SCALE,
  };
}
