import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { createInternalGuard } from "@vie/infrastructure";
import { AI_OPTIONS, type AiOptions } from "../../../infrastructure/index.js";

/** Gives the shared guard this service's secret. */
@Injectable()
export class InternalGuard implements CanActivate {
  readonly #guard: CanActivate;

  constructor(@Inject(AI_OPTIONS) { INTERNAL_AUTH_SECRET }: AiOptions) {
    this.#guard = createInternalGuard("ai", INTERNAL_AUTH_SECRET);
  }

  canActivate(context: ExecutionContext): ReturnType<CanActivate["canActivate"]> {
    return this.#guard.canActivate(context);
  }
}
