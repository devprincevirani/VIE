import { Controller, Get, UseGuards } from "@nestjs/common";
import type { LocalAiResponse } from "@vie/contracts";
import { Deployments } from "../deployments.js";
import { InternalGuard } from "./internal.guard.js";

@Controller("internal/v1/local-ai")
@UseGuards(InternalGuard)
export class LocalAiController {
  constructor(private readonly deployments: Deployments) {}

  /**
   * For the status page. Needs no database, so the page can tell the two apart. A model that could
   * not load is a problem here, but its card stays usable, because the next photo tries again.
   */
  @Get()
  async get(): Promise<LocalAiResponse> {
    const states = await this.deployments.findLocalStates();
    const used = states.length > 0;
    const problem =
      states.map((state) => state.problem).find((each) => each !== null) ??
      (states.some(({ loading }) => loading === "failed") ? "not_running" : null);
    return { used, available: used && problem === null, unavailable_reason: problem };
  }
}
