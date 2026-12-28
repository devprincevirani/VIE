import type { AiChoice, Analysis, AnalysisStatus, AnswerData, FoundObject } from "@vie/contracts";

export interface AnalysisFacts {
  id: string;
  status: AnalysisStatus;
  ai: AiChoice;
  aiName: string;
  images: { imageId: string }[];
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

/** What one model call gave. */
export interface StepOutcome {
  imageId: string;
  execution: Analysis["executions"][number];
  objects: (FoundObject & { id: string })[];
  /** The answer in the shape of a template, or null when there is none. */
  data: AnswerData | null;
}

/** The profile in the public answer. */
export const describeProfile = (version: {
  profileId: string;
  name: string;
  versionNumber: number;
}): Analysis["profile"] => ({
  id: version.profileId,
  name: version.name,
  version: version.versionNumber,
});

/** Builds the public answer. Before the analysis is finished there are no outcomes. */
export function buildAnalysis(
  facts: AnalysisFacts,
  profile: Analysis["profile"],
  outcomes: StepOutcome[] = [],
  error: Analysis["error"] = null,
): Analysis {
  return {
    contract_version: "1.0",
    id: facts.id,
    status: facts.status,
    ai: facts.ai,
    ai_name: facts.aiName,
    profile,
    images: facts.images.map(({ imageId }) => ({
      id: imageId,
      classifications: [],
      objects: outcomes
        .filter((outcome) => outcome.imageId === imageId)
        .flatMap(({ execution, objects }) =>
          objects.map(({ id, label, attributes, box, confidence }) => ({
            id,
            label,
            attributes,
            box,
            outline: null,
            confidence,
            execution_id: execution.id,
          })),
        ),
      texts: [],
    })),
    // One step looks at one photo, so there is at most one answer.
    data: outcomes[0]?.data ?? null,
    executions: outcomes.map(({ execution }) => execution),
    validation: { schema_valid: true, rule_violations: [] },
    review: { status: "not_required", reasons: [] },
    error,
    created_at: facts.createdAt.toISOString(),
    started_at: facts.startedAt?.toISOString() ?? null,
    finished_at: facts.finishedAt?.toISOString() ?? null,
  };
}
