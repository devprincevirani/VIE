import type { ImageRejectedReason } from "@vie/contracts";

/** The photo itself is the problem, so trying again would not help. */
export class PhotoRejected extends Error {
  override readonly name = "PhotoRejected";

  constructor(readonly reason: ImageRejectedReason) {
    super(`Photo rejected: ${reason}`);
  }
}
