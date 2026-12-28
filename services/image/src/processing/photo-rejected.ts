import { type ImageRejectedReason, MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE } from "@vie/contracts";

/** The photo itself is the problem, so trying again would not help. */
export class PhotoRejected extends Error {
  override readonly name = "PhotoRejected";

  constructor(readonly reason: ImageRejectedReason) {
    super(`Photo rejected: ${reason}`);
  }
}

/** Call this before a photo is opened, because a small file can claim to be a huge photo. */
export function checkSize(width: number, height: number): void {
  if (width * height > MAX_IMAGE_PIXELS || Math.max(width, height) > MAX_IMAGE_SIDE) {
    throw new PhotoRejected("too_many_pixels");
  }
}
