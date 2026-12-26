import type { AiChoice, Analysis, AnalysisStatus, FoundObject } from "@vie/contracts";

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
}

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
    data: null,
    executions: outcomes.map(({ execution }) => execution),
    validation: { schema_valid: true, rule_violations: [] },
    review: { status: "not_required", reasons: [] },
    error,
    created_at: facts.createdAt.toISOString(),
    started_at: facts.startedAt?.toISOString() ?? null,
    finished_at: facts.finishedAt?.toISOString() ?? null,
  };
}
