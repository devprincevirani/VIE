import { Controller, Get, Header } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { type StatusResponse, statusResponseSchema } from "@vie/contracts";
import { RequestId } from "@vie/observability";
import { Public } from "../../access.js";
import { DependencyChecks } from "./dependency-checks.js";

@ApiTags("Status")
@Public()
@Controller("api/v1/status")
export class StatusController {
  constructor(private readonly dependencies: DependencyChecks) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Show whether VIE works",
    description: "Always answers 200. The body says which parts are unavailable.",
  })
  @ApiOkResponse({ description: "The current status.", standardSchema: statusResponseSchema })
  async getStatus(@RequestId() requestId: string): Promise<StatusResponse> {
    const checks = await this.dependencies.run();
    return {
      status: checks.every((check) => check.status === "working") ? "working" : "degraded",
      checked_at: new Date().toISOString(),
      request_id: requestId,
      checks,
    };
  }
}
