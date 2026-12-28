import { Injectable } from "@nestjs/common";
import { type AnalysisList, analysisListSchema } from "@vie/contracts";
import { Database } from "../../../infrastructure/index.js";
import type { RequestContext } from "../../../request-context.js";
import { listAnalyses } from "../data/analyses.js";

@Injectable()
export class ListAnalyses {
  constructor(private readonly database: Database) {}

  async run(
    { organizationId }: RequestContext,
    { cursor, limit }: { cursor?: string | undefined; limit: number },
  ): Promise<AnalysisList> {
    // One extra shows whether there is a next page.
    const rows = await this.database.asOrganization(organizationId, (tx) =>
      listAnalyses(tx, cursor, limit + 1),
    );
    const page = rows.slice(0, limit);
    return analysisListSchema.parse({
      items: page.map((row) => ({
        id: row.id,
        status: row.status,
        ai: row.ai,
        ai_name: row.aiName,
        created_at: row.createdAt.toISOString(),
        finished_at: row.finishedAt?.toISOString() ?? null,
        error: row.errorCode ? { code: row.errorCode, detail: row.errorDetail } : null,
        image_id: row.images[0]?.imageId,
        object_count: row._count.objects,
      })),
      next_cursor: rows.length > limit ? page.at(-1)?.id : null,
    });
  }
}
