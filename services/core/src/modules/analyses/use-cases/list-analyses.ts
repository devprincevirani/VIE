import { Injectable } from "@nestjs/common";
import { type AnalysisList, analysisListSchema } from "@vie/contracts";
import { Database } from "../../../infrastructure/index.js";
import type { UserContext } from "../../../request-context.js";
import { Profiles } from "../../profiles/index.js";
import { listAnalyses } from "../data/analyses.js";

@Injectable()
export class ListAnalyses {
  constructor(
    private readonly database: Database,
    private readonly profiles: Profiles,
  ) {}

  async run(
    context: UserContext,
    { cursor, limit }: { cursor?: string | undefined; limit: number },
  ): Promise<AnalysisList> {
    const { rows, versions } = await this.database.asOrganization(
      context.organizationId,
      async (tx) => {
        // One extra shows whether there is a next page.
        const rows = await listAnalyses(tx, context, cursor, limit + 1);
        const versionIds = rows.map(({ profileVersionId }) => profileVersionId);
        return { rows, versions: await this.profiles.getVersions(tx, versionIds) };
      },
    );
    const page = rows.slice(0, limit);
    return analysisListSchema.parse({
      items: page.map((row) => {
        const version = versions.get(row.profileVersionId);
        return {
          id: row.id,
          status: row.status,
          ai: row.ai,
          ai_name: row.aiName,
          created_at: row.createdAt.toISOString(),
          finished_at: row.finishedAt?.toISOString() ?? null,
          error: row.errorCode ? { code: row.errorCode, detail: row.errorDetail } : null,
          image_id: row.images[0]?.imageId,
          object_count: row._count.objects,
          profile_name: version?.name,
          task: version?.definition.task.type,
        };
      }),
      next_cursor: rows.length > limit ? page.at(-1)?.id : null,
    });
  }
}
