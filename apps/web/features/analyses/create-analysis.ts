import { type Analysis, analysisSchema } from "@vie/contracts";
import { ApiError, sendJson } from "../../lib/api";

/** Names the AI and the template, so VIE never uses others than the person saw on the page. */
export async function createAnalysis(
  imageId: string,
  aiModelId: string,
  /** The template. */
  profileId: string,
  signal?: AbortSignal,
): Promise<Analysis> {
  try {
    return await sendJson("/api/v1/analyses", analysisSchema, {
      body: { image_ids: [imageId], ai_model_id: aiModelId, profile_id: profileId },
      signal,
    });
  } catch (error) {
    if (!(error instanceof ApiError && isChoiceGone(error))) throw error;
    const { code, requestId, errors } = error;
    const what = isAbout(error, "ai_model_id") ? "AI" : "template";
    throw new ApiError(`This ${what} was deleted. Choose another one.`, code, requestId, errors);
  }
}

/** Someone deleted the AI or the template after this page asked for the list. The photo is good. */
export const isChoiceGone = (error: ApiError): boolean =>
  isAbout(error, "ai_model_id") || isAbout(error, "profile_id");

const isAbout = (error: ApiError, field: string): boolean =>
  error.errors.some(({ path }) => path === field);
