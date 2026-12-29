import type { Box } from "@vie/contracts";

export interface Photo {
  address: string;
  /** Its width divided by its height. */
  ratio: number;
}

/**
 * The part of the photo with one object in its middle, and a little of what is around it. It fills an
 * area of any shape (its width divided by its height). Everything is measured in heights of the photo.
 */
export function cutPicture(
  { address, ratio }: Photo,
  box: Box,
  shape: number,
): React.CSSProperties {
  const [width, height] = [box.width * ratio, box.height];
  // Very small objects need more around them, or nobody knows what they are.
  const tall = Math.min(
    Math.max(height * 1.15, (width * 1.15) / shape, 0.16),
    // Never more than the photo has, so there are no empty edges.
    Math.min(1, ratio / shape),
  );
  const wide = tall * shape;
  /** How CSS counts: 0% is the start of the photo, and 100% is its end. */
  const place = (middle: number, full: number, part: number) =>
    full - part < 0.001
      ? 50
      : (Math.min(Math.max(middle - part / 2, 0), full - part) / (full - part)) * 100;
  return {
    aspectRatio: shape,
    backgroundImage: `url(${JSON.stringify(address)})`,
    backgroundRepeat: "no-repeat",
    backgroundSize: `${(ratio / wide) * 100}% ${100 / tall}%`,
    backgroundPosition: `${place(box.x * ratio + width / 2, ratio, wide)}% ${place(box.y + height / 2, 1, tall)}%`,
  };
}
