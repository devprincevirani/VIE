import { type Analysis, analysisSchema } from "@vie/contracts";
import { ApiError, sendJson } from "../../lib/api";

/** Names the AI, so a photo never goes to another one than the person saw on the page. */
export async function createAnalysis(
  imageId: string,
  aiModelId: string,
  signal?: AbortSignal,
): Promise<Analysis> {
  try {
    return await sendJson("/api/v1/analyses", analysisSchema, {
      body: { image_ids: [imageId], ai_model_id: aiModelId },
      signal,
    });
  } catch (error) {
    if (!(error instanceof ApiError && isAiGone(error))) throw error;
    const { code, requestId, errors } = error;
    throw new ApiError("This AI was deleted. Choose another one.", code, requestId, errors);
  }
}

/** Someone deleted the AI after this page asked for the list. The photo is still good. */
export const isAiGone = (error: ApiError): boolean =>
  error.errors.some(({ path }) => path === "ai_model_id");
