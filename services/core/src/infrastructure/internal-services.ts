import { randomUUID } from "node:crypto";
import { deploymentsResponseSchema } from "@vie/contracts";
import { InternalClient, type InternalClientOptions } from "@vie/infrastructure";
import { TEST_ORGANIZATION_ID } from "../request-context.js";

const HEALTH_TIMEOUT_MS = 1_500;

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
  /** Throws when the model on this computer cannot be used, also while it starts. */
  async pingLocalModel(): Promise<void> {
    const { deployments } = await this.request(deploymentsResponseSchema, "/deployments", {
      organizationId: TEST_ORGANIZATION_ID,
      requestId: `status-${randomUUID()}`,
    });
    const local = deployments.find(({ ai }) => ai === "local");
    if (!local?.available) {
      throw new Error(`The local AI cannot be used: ${local?.unavailable_reason ?? "unknown"}`);
    }
  }
}
