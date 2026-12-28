import { Controller, Get } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../infrastructure/index.js";

/** For the system that runs this service. */
@Controller("health")
export class HealthController {
  constructor(private readonly database: Database) {}

  /** Checks only this process. A restart would not fix PostgreSQL. */
  @Get("live")
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  /** Leaves out Redis and the models, because this process answers without them. */
  @Get("ready")
  async ready(): Promise<{ status: "ok" }> {
    try {
      await this.database.ping();
    } catch {
      throw new ProblemException("service_unavailable", "Unavailable: database.");
    }
    return { status: "ok" };
  }
}
