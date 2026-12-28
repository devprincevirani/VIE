import type { Box } from "@vie/contracts";

export interface Photo {
  address: string;
  /** Its width divided by its height. */
  ratio: number;
}

/** A small square of the photo with one object in its middle, and a little of what is around it. */
export function ObjectPicture({
  photo: { address, ratio },
  box,
  color,
  className = "size-12",
}: {
  photo: Photo;
  box: Box;
  color: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`block shrink-0 rounded-code border-2 bg-idle-band bg-origin-border bg-no-repeat ${className}`}
      style={{ borderColor: color, ...cutSquare(address, ratio, box) }}
    />
  );
}

/** Everything is measured in heights of the photo, so the square is a square. */
export function cutSquare(address: string, ratio: number, box: Box): React.CSSProperties {
  const [width, height] = [box.width * ratio, box.height];
  // Very small objects need more around them, or nobody knows what they are.
  const side = Math.min(Math.max(width * 1.2, height * 1.2, 0.14), Math.max(ratio, 1));
  /** How CSS counts: 0% is the start of the photo, and 100% is its end. */
  const place = (middle: number, full: number) =>
    full <= side
      ? 50
      : (Math.min(Math.max(middle - side / 2, 0), full - side) / (full - side)) * 100;
  return {
    backgroundImage: `url(${JSON.stringify(address)})`,
    backgroundSize: `${(ratio / side) * 100}% ${100 / side}%`,
    backgroundPosition: `${place(box.x * ratio + width / 2, ratio)}% ${place(box.y + height / 2, 1)}%`,
  };
}
