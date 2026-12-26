import { Controller, Get, Header, Logger } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  aiChoiceSchema,
  type AiOption,
  type AiOptionsResponse,
  aiOptionSchema,
  aiOptionsResponseSchema,
  type DeploymentsResponse,
  deploymentsResponseSchema,
} from "@vie/contracts";
import { InternalCallError } from "@vie/infrastructure";
import { RequestId } from "@vie/observability";
import { AiService } from "../../infrastructure/index.js";
import { TEST_ORGANIZATION_ID } from "../../request-context.js";

/** Shown while the AI service cannot tell which models it uses. */
const UNKNOWN_MODEL = { local: "Local AI", online: "Online AI" };

@ApiTags("Analyses")
@Controller("api/v1/ai-options")
export class AiOptionsController {
  readonly #logger = new Logger(AiOptionsController.name);

  constructor(private readonly aiService: AiService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Show which AI can be used",
    description: "Always answers 200. An option that cannot be used says why.",
  })
  @ApiOkResponse({ description: "Both options.", standardSchema: aiOptionsResponseSchema })
  async getOptions(@RequestId() requestId: string): Promise<AiOptionsResponse> {
    const deployments = await this.#getDeployments(requestId);
    return {
      options: aiChoiceSchema.options.map((ai): AiOption => {
        const deployment = deployments.find((each) => each.ai === ai);
        return deployment
          ? aiOptionSchema.parse(deployment)
          : { ai, model: UNKNOWN_MODEL[ai], available: false, unavailable_reason: "not_running" };
      }),
    };
  }

  /** Empty when the AI service is down, so the page that asks still works. */
  async #getDeployments(requestId: string): Promise<DeploymentsResponse["deployments"]> {
    try {
      const { deployments } = await this.aiService.request(
        deploymentsResponseSchema,
        "/deployments",
        { organizationId: TEST_ORGANIZATION_ID, requestId },
      );
      return deployments;
    } catch (error) {
      if (!(error instanceof InternalCallError)) throw error;
      this.#logger.warn({ err: error }, "The AI service did not say which models it has");
      return [];
    }
  }
}
