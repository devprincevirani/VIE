import type { IncomingMessage } from "node:http";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";

/** The names under which a person on this computer opens VIE, and the web app's name for Core. */
const LOCAL_NAMES = new Set(["localhost", "127.0.0.1", "[::1]", "core"]);

/**
 * There is no sign-in until M4, so any website that a person opens could use VIE through their
 * browser. This refuses those requests in two ways. The browser itself says when a request comes
 * from another website, and an old browser at least names that website. And a website that points
 * its own name at this computer is known by that name. The web app passes on the name that the
 * browser used in x-forwarded-host.
 */
export class LocalOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { headers } = context.switchToHttp().getRequest<IncomingMessage>();
    const site = headers["sec-fetch-site"];
    const names = [headers.host ?? "", headers["x-forwarded-host"] ?? headers.host ?? ""].map(
      (name) => `http://${String(name)}`,
    );
    if (headers.origin !== undefined) names.push(headers.origin);
    if (
      (site === undefined || site === "same-origin" || site === "none") &&
      names.every((name) => LOCAL_NAMES.has(URL.parse(name)?.hostname ?? ""))
    ) {
      return true;
    }
    throw new ProblemException(
      "unauthorized",
      "VIE answers only on this computer. Open it at http://localhost:3001.",
    );
  }
}
