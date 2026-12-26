import {
  type AiChoice,
  type ImageRejectedReason,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_SIDE,
  type ModelErrorType,
} from "@vie/contracts";

const IMAGE_UNAVAILABLE = "VIE could not load the photo. Try again later.";
const IMAGE_DELETED = "The photo was deleted before the AI could look at it.";

const MODEL_ERRORS: Record<AiChoice, Record<ModelErrorType, string>> = {
  local: {
    rate_limited: "The local AI is busy. Try again later.",
    timeout: "The local AI took too long. Try again or use the online AI.",
    provider_unavailable: "The local AI is not running.",
    invalid_output: "The local AI gave an answer that cannot be used. Try again.",
    invalid_credentials: "The local AI does not accept our key.",
    unsupported_task: "The local AI cannot do this task. Use the online AI.",
    content_blocked: "The local AI refused to look at this photo.",
    image_unavailable: IMAGE_UNAVAILABLE,
    image_deleted: IMAGE_DELETED,
  },
  online: {
    rate_limited: "The online AI has reached its limit. Try again later or use the local AI.",
    timeout: "The online AI took too long. Try again or use the local AI.",
    provider_unavailable: "The online AI is not available. Try again later or use the local AI.",
    invalid_output: "The online AI gave an answer that cannot be used. Try again.",
    invalid_credentials: "The key for the online AI is missing or wrong. Use the local AI.",
    unsupported_task: "The online AI cannot do this task. Use the local AI.",
    content_blocked: "The online AI refused to look at this photo. Use the local AI.",
    image_unavailable: IMAGE_UNAVAILABLE,
    image_deleted: IMAGE_DELETED,
  },
};

export const IMAGE_TOO_LATE = "The photo was not ready within an hour. Upload it again.";

const REJECTED_IMAGES: Record<ImageRejectedReason, string> = {
  unsupported_format: "This file is not a photo in a format that VIE can read.",
  too_large: `The photo is larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`,
  too_many_pixels: `The photo is too large. It can have ${MAX_IMAGE_PIXELS / 1_000_000} million pixels, and ${MAX_IMAGE_SIDE.toLocaleString("en-US")} on one side.`,
  damaged: "The photo is damaged and cannot be opened.",
};

export function describeModelError(type: ModelErrorType, ai: AiChoice): string {
  return MODEL_ERRORS[ai][type];
}

/** reason is null when the photo does not exist any more. */
export function describeRejectedImage(reason: ImageRejectedReason | null): string {
  return reason ? REJECTED_IMAGES[reason] : "The photo no longer exists.";
}
