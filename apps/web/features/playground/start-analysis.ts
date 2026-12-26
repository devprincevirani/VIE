import {
  type AiChoice,
  analysisSchema,
  createImageResponseSchema,
  imageSchema,
} from "@vie/contracts";
import { ApiError, sendJson } from "../../lib/api";
import { uploadFile } from "../../lib/upload-file";

export type Step =
  { name: "preparing" } | { name: "uploading"; share: number } | { name: "starting" };

/** What is already done for one photo, so a new try continues from there. */
export interface SentPhoto {
  file: File;
  imageId: string | null;
  completed: boolean;
}

/**
 * Sends the photo, starts the analysis and returns its ID.
 * Throws ApiError when a step fails. Call it again with the same `photo` to continue.
 */
export async function startAnalysis(
  photo: SentPhoto,
  ai: AiChoice,
  options: { onStep: (step: Step) => void; signal: AbortSignal },
): Promise<string> {
  const { onStep, signal } = options;
  if (photo.imageId === null) {
    onStep({ name: "preparing" });
    const { image, upload } = await sendJson(
      "/api/v1/images",
      createImageResponseSchema,
      { file_name: photo.file.name, size_bytes: photo.file.size },
      signal,
    );
    onStep({ name: "uploading", share: 0 });
    await uploadFile(photo.file, upload, {
      signal,
      onProgress: (share) => {
        onStep({ name: "uploading", share });
      },
    });
    photo.imageId = image.id;
  }

  onStep({ name: "starting" });
  try {
    if (!photo.completed) {
      await sendJson(`/api/v1/images/${photo.imageId}/complete`, imageSchema, undefined, signal);
      photo.completed = true;
    }
    const analysis = await sendJson(
      "/api/v1/analyses",
      analysisSchema,
      { image_ids: [photo.imageId], ai },
      signal,
    );
    return analysis.id;
  } catch (error) {
    // VIE does not accept this upload, so the next try must send the photo again.
    if (
      error instanceof ApiError &&
      ["not_found", "conflict", "invalid_request"].includes(error.code)
    ) {
      photo.imageId = null;
      photo.completed = false;
    }
    throw error;
  }
}
