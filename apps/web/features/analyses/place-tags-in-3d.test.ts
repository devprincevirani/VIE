import { expect, it } from "vitest";
import { placeTagsIn3d } from "./place-tags-in-3d";
import { toScreen, type View } from "./view-in-3d";

const STAGE = { width: 800, height: 560 };
const PHOTO = { width: 680, height: 510 };
const TAG = { width: 29, height: 20 };
const view: View = { turn: { x: 14, y: -32 }, eye: 1504, scale: 0.8, shift: 40 };

it("keeps every number apart and on the stage at the start angle", () => {
  // Small objects close together, which all lift to another height.
  const pieces = Array.from({ length: 24 }, (_, index) => ({
    box: { x: 0.4 + (index % 6) * 0.02, y: 0.4 + (index % 4) * 0.03, width: 0.03, height: 0.03 },
    height: index * 10,
  }));
  const places = placeTagsIn3d(
    pieces,
    PHOTO,
    STAGE,
    pieces.map(() => TAG),
    view,
  ).map(({ x, y, fromRight, size }, index) => {
    const at = toScreen(
      {
        x: (x - 0.5) * PHOTO.width,
        y: (y - 0.5) * PHOTO.height,
        z: pieces[index]?.height ?? 0,
      },
      view,
    );
    expect(at.size * size).toBeCloseTo(1);
    return {
      x: at.x + STAGE.width / 2 - (fromRight ? TAG.width : 0),
      y: at.y + STAGE.height / 2,
    };
  });

  places.forEach((place, index) => {
    const covering = places
      .slice(index + 1)
      .filter(
        (other) =>
          Math.abs(place.x - other.x) < TAG.width - 0.01 &&
          Math.abs(place.y - other.y) < TAG.height - 0.01,
      );
    expect(covering).toEqual([]);
    expect(place.x).toBeGreaterThanOrEqual(-0.01);
    expect(place.x).toBeLessThanOrEqual(STAGE.width - TAG.width + 0.01);
    expect(place.y).toBeGreaterThanOrEqual(-0.01);
    expect(place.y).toBeLessThanOrEqual(STAGE.height - TAG.height + 0.01);
  });
});
