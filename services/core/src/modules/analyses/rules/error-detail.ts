import {
  type AiChoice,
  type ImageRejectedReason,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_SIDE,
  type ModelErrorType,
} from "@vie/contracts";

export const IMAGE_TOO_LATE = "The photo was not ready within an hour. Upload it again.";

/** For an analysis from before people could choose an AI. */
export const NO_SAVED_AI = "VIE was updated while this photo waited. Try again.";

const REJECTED_IMAGES: Record<ImageRejectedReason, string> = {
  unsupported_format: "This file is not a photo in a format that VIE can read.",
  too_large: `The photo is larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`,
  too_many_pixels: `The photo is too large. It can have ${MAX_IMAGE_PIXELS / 1_000_000} million pixels, and ${MAX_IMAGE_SIDE.toLocaleString("en-US")} on one side.`,
  damaged: "The photo is damaged and cannot be opened.",
};

/** aiName is the platform, such as "Groq". */
export function describeModelError(type: ModelErrorType, ai: AiChoice, aiName: string): string {
  const isLocal = ai === "local";
  const texts: Record<ModelErrorType, string> = {
    rate_limited: isLocal
      ? `${aiName} is busy. Try again later or choose another AI.`
      : `${aiName} has reached its limit. Try again later or choose another AI.`,
    timeout: `${aiName} took too long. Try again or choose another AI.`,
    provider_unavailable: isLocal
      ? `${aiName} is not running. Try again later or choose another AI.`
      : `${aiName} is not available. Try again later or choose another AI.`,
    invalid_output: `${aiName} gave an answer that VIE cannot use. Try again or choose another model.`,
    // An AI on this computer has no key that a person can change.
    invalid_credentials: isLocal
      ? `${aiName} does not let VIE in. Choose another AI.`
      : `The key for ${aiName} is missing or wrong. An admin can change it on the page AI models.`,
    // Platforms say this when the model is for text only, or cannot answer in the format VIE needs.
    unsupported_task: `The model on ${aiName} cannot read photos or cannot give the kind of answer that VIE needs. Choose another model.`,
    content_blocked: `${aiName} refused to look at this photo. Choose another AI.`,
    image_unavailable: "VIE could not load the photo. Try again later.",
    image_deleted: "The photo was deleted before the AI could look at it.",
    ai_deleted: "This AI was deleted. Choose another one and try again.",
  };
  return texts[type];
}

/** reason is null when the photo does not exist any more. */
export function describeRejectedImage(reason: ImageRejectedReason | null): string {
  return reason ? REJECTED_IMAGES[reason] : "The photo no longer exists.";
}
