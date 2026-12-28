import { randomUUID } from "node:crypto";
import { localAiResponseSchema } from "@vie/contracts";
import { InternalClient, type InternalClientOptions, timeLimit } from "@vie/infrastructure";
import { TEST_ORGANIZATION_ID } from "../request-context.js";

const HEALTH_TIMEOUT_MS = timeLimit(1_500);

class Service extends InternalClient {
  constructor(private readonly service: InternalClientOptions) {
    super(service);
  }

  /** Throws when the service or its database does not work. */
  async ping(): Promise<void> {
    const { to, baseUrl } = this.service;
    const response = await fetch(new URL("/health/ready", baseUrl), {
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error(`${to} answered ${response.status}`);
  }
}

export class ImageService extends Service {}

export class AiService extends Service {
  /** What the AI service said last. Until its first answer, VIE expects a local AI. */
  hasLocalAi = true;

  /** Throws when the model on this computer cannot be used, also while it starts. */
  async pingLocalModel(): Promise<void> {
    const { used, available, unavailable_reason } = await this.request(
      localAiResponseSchema,
      "/local-ai",
      { organizationId: TEST_ORGANIZATION_ID, requestId: `status-${randomUUID()}` },
    );
    this.hasLocalAi = used;
    if (used && !available) {
      throw new Error(`The local AI cannot be used: ${unavailable_reason ?? "unknown"}`);
    }
  }
}
