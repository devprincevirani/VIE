import { Controller, Get } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { ProblemException } from "@vie/service-kit";
import { Public } from "../../access.js";
import { DependencyChecks } from "./dependency-checks.js";

/** For the system that runs Core, not for customers. */
@ApiExcludeController()
@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly dependencies: DependencyChecks) {}

  /** Checks only this process. A restart would not fix PostgreSQL or Redis. */
  @Get("live")
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  /** Leaves out Redis. Without it Core still answers, and new work waits in the database. */
  @Get("ready")
  async ready(): Promise<{ status: "ok" }> {
    const { status } = await this.dependencies.checkDatabase();
    if (status === "unavailable") {
      throw new ProblemException("service_unavailable", "Unavailable: database.");
    }
    return { status: "ok" };
  }
}
