import type { Box } from "@vie/contracts";
import { placeTags, type Size } from "./place-tags";
import { toScene, toScreen, type View } from "./view-in-3d";

export interface Label {
  /** From 0 to 1 of the photo. */
  x: number;
  y: number;
  /** The name of a chosen object needs space, so on the right half of the photo it goes to the left. */
  fromRight: boolean;
  /** Makes up for the distance, so every number has the same size at the start. */
  size: number;
}

/**
 * Finds a place for the number of each object that is lifted off the photo. At the start angle no
 * number covers another one. The number then stays at that place of its object while a person turns
 * the photo.
 */
export function placeTagsIn3d(
  pieces: { box: Box; height: number }[],
  photo: Size,
  stage: Size,
  tags: Size[],
  view: View,
): Label[] {
  const seen = pieces.map(({ box, height }) => toShares(seenArea(box, height, photo, view), stage));
  return placeTags(seen, stage, tags).map(({ x, y }, index) => {
    const height = pieces[index]?.height ?? 0;
    const width = tags[index]?.width ?? 0;
    const fromRight = x + width / 2 > stage.width / 2;
    const corner = {
      x: x + (fromRight ? width : 0) - stage.width / 2,
      y: y - stage.height / 2,
    };
    const place = toScene(corner, height, view);
    return {
      x: place.x / photo.width + 0.5,
      y: place.y / photo.height + 0.5,
      fromRight,
      size: 1 / toScreen(place, view).size,
    };
  });
}

/** The part of the screen that is inside a turned box, as far as it has straight sides. */
function seenArea({ x, y, width, height }: Box, z: number, photo: Size, view: View) {
  const corner = (right: number, down: number) =>
    toScreen(
      {
        x: (x + right * width - 0.5) * photo.width,
        y: (y + down * height - 0.5) * photo.height,
        z,
      },
      view,
    );
  const [topLeft, topRight] = [corner(0, 0), corner(1, 0)];
  const [bottomLeft, bottomRight] = [corner(0, 1), corner(1, 1)];
  const between = (start: number, end: number): [number, number] =>
    start < end ? [start, end] : [(start + end) / 2, (start + end) / 2];
  return {
    across: between(Math.max(topLeft.x, bottomLeft.x), Math.min(topRight.x, bottomRight.x)),
    down: between(Math.max(topLeft.y, topRight.y), Math.min(bottomLeft.y, bottomRight.y)),
  };
}

function toShares({ across, down }: ReturnType<typeof seenArea>, stage: Size): Box {
  return {
    x: across[0] / stage.width + 0.5,
    y: down[0] / stage.height + 0.5,
    width: (across[1] - across[0]) / stage.width,
    height: (down[1] - down[0]) / stage.height,
  };
}
