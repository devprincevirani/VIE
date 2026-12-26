import { Injectable } from "@nestjs/common";
import type { Analysis } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../../infrastructure/index.js";
import type { RequestContext } from "../../../request-context.js";
import { Profiles } from "../../profiles/index.js";
import { findAnalysis, findResult } from "../data/analyses.js";
import { buildAnalysis } from "../rules/result.js";

@Injectable()
export class GetAnalysis {
  constructor(
    private readonly database: Database,
    private readonly profiles: Profiles,
  ) {}

  run({ organizationId }: RequestContext, id: string): Promise<Analysis> {
    return this.database.asOrganization(organizationId, async (tx) => {
      const analysis = await findAnalysis(tx, id);
      if (!analysis) throw new ProblemException("not_found", "There is no analysis with this ID.");
      const result = await findResult(tx, id);
      if (result) return { ...result, ai_name: analysis.aiName };
      const version = await this.profiles.getVersion(tx, analysis.profileVersionId);
      return buildAnalysis(analysis, { id: version.profileId, version: version.versionNumber });
    });
  }
}
