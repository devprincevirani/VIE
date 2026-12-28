import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { createInternalGuard } from "@vie/infrastructure";

export const INTERNAL_AUTH_SECRET = Symbol("INTERNAL_AUTH_SECRET");

/** Gives the shared guard its secret, so a controller can name it in @UseGuards. */
@Injectable()
export class InternalGuard implements CanActivate {
  readonly #guard: CanActivate;

  constructor(@Inject(INTERNAL_AUTH_SECRET) secret: string) {
    this.#guard = createInternalGuard("image", secret);
  }

  canActivate(context: ExecutionContext): ReturnType<CanActivate["canActivate"]> {
    return this.#guard.canActivate(context);
  }
}
