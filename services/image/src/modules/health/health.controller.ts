import { setTimeout as delay } from "node:timers/promises";
import { Controller, Get } from "@nestjs/common";
import { timeLimit } from "@vie/infrastructure";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../infrastructure/index.js";

/** For the system that runs the service, not for customers. */
@Controller("health")
export class HealthController {
  constructor(private readonly database: Database) {}

  /** Checks only this process. A restart would not fix PostgreSQL or Redis. */
  @Get("live")
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  /** Leaves out Redis. Without it uploads still work, and the worker finds the photos later. */
  @Get("ready")
  async ready(): Promise<{ status: "ok" }> {
    const isWorking = await Promise.race([
      this.database.ping().then(
        () => true,
        () => false,
      ),
      delay(timeLimit(1_500), false, { ref: false }),
    ]);
    if (!isWorking) throw new ProblemException("service_unavailable", "Unavailable: database.");
    return { status: "ok" };
  }
}
