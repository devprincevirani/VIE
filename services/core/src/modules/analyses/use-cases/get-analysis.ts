import { Injectable } from "@nestjs/common";
import type { Analysis, AnswerData } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../../infrastructure/index.js";
import type { UserContext } from "../../../request-context.js";
import { Profiles } from "../../profiles/index.js";
import { findAnalysis, findResult } from "../data/analyses.js";
import { orderAnswer } from "../rules/order-answer.js";
import { buildAnalysis, describeProfile } from "../rules/result.js";

@Injectable()
export class GetAnalysis {
  constructor(
    private readonly database: Database,
    private readonly profiles: Profiles,
  ) {}

  run(context: UserContext, id: string): Promise<Analysis> {
    return this.database.asOrganization(context.organizationId, async (tx) => {
      const analysis = await findAnalysis(tx, context, id);
      if (!analysis) throw new ProblemException("not_found", "There is no analysis with this ID.");
      const version = await this.profiles.getVersion(tx, analysis.profileVersionId);
      const profile = describeProfile(version);
      const result = await findResult(tx, id);
      if (!result) return buildAnalysis(analysis, profile);
      const { task } = version.definition;
      const data =
        task.type === "extract"
          ? (orderAnswer(task.answer, result.data) as AnswerData | null)
          : result.data;
      return { ...result, ai_name: analysis.aiName, profile, data };
    });
  }
}
