import type { Image } from "@vie/contracts";

/** null when the photo does not exist any more. */
export type ImageState = Pick<Image, "status" | "rejected_reason"> | null;

/** An analysis waits until its photo is ready, rejected or gone. */
export function isWaiting(image: ImageState): boolean {
  return image?.status === "waiting_for_upload" || image?.status === "processing";
}
