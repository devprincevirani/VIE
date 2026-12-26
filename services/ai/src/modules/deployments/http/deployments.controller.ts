import { Controller, Get, UseGuards } from "@nestjs/common";
import type { DeploymentsResponse } from "@vie/contracts";
import { Deployments } from "../deployments.js";
import { InternalGuard } from "./internal.guard.js";

@Controller("internal/v1/deployments")
@UseGuards(InternalGuard)
export class DeploymentsController {
  constructor(private readonly deployments: Deployments) {}

  /** Needs no database, so people can always see which AI they can choose. */
  @Get()
  async list(): Promise<DeploymentsResponse> {
    return {
      deployments: await Promise.all(
        this.deployments.all.map(async ({ name, ai, model, tasks, adapter }) => {
          const problem = await adapter.findProblem();
          return {
            name,
            ai,
            model: model.name,
            tasks,
            available: problem === null,
            unavailable_reason: problem,
          };
        }),
      ),
    };
  }
}
