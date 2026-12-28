import { type Analysis, analysisSchema, type Image, imageSchema } from "@vie/contracts";
import { ApiError, getJson } from "../../lib/api";
import { isFinished } from "./describe-analysis";

export const ASK_AGAIN_AFTER_MS = 1_000;

export interface AnalysisView {
  analysis: Analysis | null;
  image: Image | null;
  /** The photo was deleted. The analysis stays. */
  photoDeleted: boolean;
  /** The last request failed. The page keeps trying, except when the analysis does not exist. */
  problem: string | null;
  notFound: boolean;
}

/** Reports every change until the analysis is finished, or until the signal stops it. */
export async function followAnalysis(
  id: string,
  signal: AbortSignal,
  onChange: (view: AnalysisView) => void,
): Promise<void> {
  const stopped = () => signal.aborted;
  let analysis: Analysis | null = null;
  let image: Image | null = null;
  let photoDeleted = false;
  while (!stopped()) {
    try {
      analysis = await getJson(
        `/api/v1/analyses/${encodeURIComponent(id)}`,
        analysisSchema,
        signal,
      );
      const imageId = analysis.images[0]?.id;
      if (imageId !== undefined && image?.status !== "ready" && !photoDeleted) {
        image = await getImage(imageId, signal);
        photoDeleted = image === null;
      }
      onChange({ analysis, image, photoDeleted, problem: null, notFound: false });
      if (isFinished(analysis)) return;
    } catch (error) {
      if (stopped()) return;
      // An address that is not an ID gets "invalid_request".
      const notFound =
        error instanceof ApiError &&
        (error.code === "not_found" || (analysis === null && error.code === "invalid_request"));
      onChange({
        analysis,
        image,
        photoDeleted,
        problem: error instanceof ApiError ? error.message : "VIE did not answer.",
        notFound,
      });
      if (notFound) return;
    }
    await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_AFTER_MS));
  }
}

/** null when the photo was deleted. */
export async function getImage(id: string, signal?: AbortSignal): Promise<Image | null> {
  try {
    return await getJson(`/api/v1/images/${id}`, imageSchema, signal);
  } catch (error) {
    if (error instanceof ApiError && error.code === "not_found") return null;
    throw error;
  }
}
