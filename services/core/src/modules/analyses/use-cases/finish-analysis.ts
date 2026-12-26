import { Injectable } from "@nestjs/common";
import type { Analysis } from "@vie/contracts";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import { Profiles } from "../../profiles/index.js";
import { changeStatus, getAnalysis, saveResult } from "../data/analyses.js";
import { buildAnalysis, type StepOutcome } from "../rules/result.js";

export interface Ending {
  /** null when the analysis succeeded. */
  error: Analysis["error"];
  outcomes: StepOutcome[];
  /** What VIE pays. It is saved, and never part of the public answer. */
  costMicros?: number;
}

@Injectable()
export class FinishAnalysis {
  constructor(private readonly profiles: Profiles) {}

  /** False when the analysis was already finished. Then nothing changes. */
  async run(
    tx: DatabaseTransaction,
    analysisId: string,
    { error, outcomes, costMicros = 0 }: Ending,
  ): Promise<boolean> {
    const changed = await changeStatus(tx, analysisId, error ? "failed" : "completed", {
      finishedAt: new Date(),
      errorCode: error?.code ?? null,
      errorDetail: error?.detail ?? null,
      providerCostMicros: costMicros,
    });
    if (!changed) return false;

    const analysis = await getAnalysis(tx, analysisId);
    const { profileId, versionNumber } = await this.profiles.getVersion(
      tx,
      analysis.profileVersionId,
    );
    const profile = { id: profileId, version: versionNumber };
    const result = buildAnalysis(analysis, profile, outcomes, error);
    await saveResult(tx, analysis.organizationId, result);
    return true;
  }
}
