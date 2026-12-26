import { Controller, Get } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { ProblemException } from "@vie/service-kit";
import { DependencyChecks } from "./dependency-checks.js";

/** For the system that runs Core, not for customers. */
@ApiExcludeController()
@Controller("health")
export class HealthController {
  constructor(private readonly dependencies: DependencyChecks) {}

  /** Checks only this process. A restart would not fix PostgreSQL or Redis. */
  @Get("live")
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  @Get("ready")
  async ready(): Promise<{ status: "ok" }> {
    const unavailable = (await this.dependencies.run())
      .filter((check) => check.status === "unavailable")
      .map((check) => check.name);
    if (unavailable.length > 0) {
      throw new ProblemException("service_unavailable", `Unavailable: ${unavailable.join(", ")}.`);
    }
    return { status: "ok" };
  }
}
