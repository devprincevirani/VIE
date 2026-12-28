import { Controller, Get, UseGuards } from "@nestjs/common";
import type { LocalAiResponse } from "@vie/contracts";
import { Deployments } from "../deployments.js";
import { InternalGuard } from "./internal.guard.js";

@Controller("internal/v1/local-ai")
@UseGuards(InternalGuard)
export class LocalAiController {
  constructor(private readonly deployments: Deployments) {}

  /** Needs no database, so the status page can tell the two apart. */
  @Get()
  async get(): Promise<LocalAiResponse> {
    const problem = await this.deployments.localAdapter.findProblem();
    return { available: problem === null, unavailable_reason: problem };
  }
}
