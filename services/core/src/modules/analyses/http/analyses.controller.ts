import { ServerResponse } from "node:http";
import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Res } from "@nestjs/common";
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  type Analysis,
  type AnalysisList,
  analysisListSchema,
  analysisSchema,
  type CreateAnalysisRequest,
  createAnalysisRequestSchema,
} from "@vie/contracts";
import { z } from "zod";
import { CurrentContext } from "../../../access.js";
import { type IdParams, idParamsSchema } from "../../../id-params.js";
import type { UserContext } from "../../../request-context.js";
import { CreateAnalysis } from "../use-cases/create-analysis.js";
import { GetAnalysis } from "../use-cases/get-analysis.js";
import { ListAnalyses } from "../use-cases/list-analyses.js";

const listQuerySchema = z.object({
  /** next_cursor of the page before. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
type ListQuery = z.infer<typeof listQuerySchema>;

@ApiTags("Analyses")
@Controller("api/v1/analyses")
export class AnalysesController {
  constructor(
    private readonly createAnalysis: CreateAnalysis,
    private readonly getAnalysis: GetAnalysis,
    private readonly listAnalyses: ListAnalyses,
  ) {}

  @Post()
  @HttpCode(202)
  @ApiOperation({
    summary: "Start an analysis",
    description: "Answers at once. Ask for the analysis again until it is finished.",
  })
  @ApiAcceptedResponse({
    description: "The new analysis. The Location header is its address.",
    standardSchema: analysisSchema,
  })
  async create(
    @Body({ schema: createAnalysisRequestSchema }) body: CreateAnalysisRequest,
    @CurrentContext() context: UserContext,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<Analysis> {
    const analysis = await this.createAnalysis.run(context, body);
    response.setHeader("Location", `/api/v1/analyses/${analysis.id}`);
    return analysis;
  }

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "List analyses, newest first" })
  @ApiOkResponse({ description: "One page.", standardSchema: analysisListSchema })
  list(
    @Query({ schema: listQuerySchema }) query: ListQuery,
    @CurrentContext() context: UserContext,
  ): Promise<AnalysisList> {
    return this.listAnalyses.run(context, query);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Show an analysis and its result" })
  @ApiOkResponse({ description: "The analysis.", standardSchema: analysisSchema })
  get(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @CurrentContext() context: UserContext,
  ): Promise<Analysis> {
    return this.getAnalysis.run(context, id);
  }
}
