import type { IncomingMessage } from "node:http";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";

/** The names under which a person on this computer opens VIE, and the web app's name for Core. */
const LOCAL_NAMES = ["localhost", "127.0.0.1", "[::1]", "core"];

/**
 * Protects the login. The browser of a person who is logged in can add their cookie to requests that
 * another website makes, so that website could use VIE in their name. This refuses those requests in
 * two ways. The browser itself says when a request comes from another website, and an old browser at
 * least names that website. And a website that points its own name at this computer is known by that
 * name. The web app passes on the name that the browser used in x-forwarded-host.
 */
export class KnownAddressGuard implements CanActivate {
  readonly #names: Set<string>;
  readonly #advice: string;

  /** The public host is the name under which people open VIE through the internet, if they can. */
  constructor(publicHost?: string) {
    this.#names = new Set(publicHost ? [...LOCAL_NAMES, publicHost] : LOCAL_NAMES);
    this.#advice = publicHost
      ? `VIE answers only at https://${publicHost}.`
      : "VIE answers only on this computer. Open it at http://localhost:3001.";
  }

  canActivate(context: ExecutionContext): boolean {
    const { headers } = context.switchToHttp().getRequest<IncomingMessage>();
    const site = headers["sec-fetch-site"];
    const names = [headers.host ?? "", headers["x-forwarded-host"] ?? headers.host ?? ""].map(
      (name) => `http://${String(name)}`,
    );
    if (headers.origin !== undefined) names.push(headers.origin);
    if (
      (site === undefined || site === "same-origin" || site === "none") &&
      names.every((name) => this.#names.has(URL.parse(name)?.hostname ?? ""))
    ) {
      return true;
    }
    throw new ProblemException("unauthorized", this.#advice);
  }
}
