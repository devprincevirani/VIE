import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ProblemException } from "@vie/service-kit";
import { ACCESS, type Access, type SignedInRequest } from "../../access.js";
import { SessionCookie } from "./session-cookie.js";
import { Sessions } from "./sessions.js";

/** Guards every address of Core. An address without a rule is only for people who are logged in. */
@Injectable()
export class SignInGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: Sessions,
    private readonly cookie: SessionCookie,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const access = this.reflector.getAllAndOverride<Access | undefined>(ACCESS, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (access === "public") return true;
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const token = this.cookie.read(request);
    const signedIn = token ? await this.sessions.find(token) : null;
    if (!signedIn) throw new ProblemException("unauthorized", "Log in first.");
    if (access === "admin" && signedIn.user.role !== "admin") {
      throw new ProblemException("forbidden");
    }
    request.signedIn = signedIn;
    return true;
  }
}
