import type { IncomingMessage, ServerResponse } from "node:http";
import { SESSION_DAYS } from "./sessions.js";

/** Keeps a person logged in. Scripts on a page cannot read it, and other websites cannot send it. */
export class SessionCookie {
  readonly #name: string;
  readonly #rules: string;

  /** Secure is for a VIE with a public address, which always has https. */
  constructor(isSecure: boolean) {
    // A browser accepts "__Host-" only with Secure, and never from another name of the same website.
    this.#name = isSecure ? "__Host-vie_session" : "vie_session";
    this.#rules = `Path=/; HttpOnly; SameSite=Lax${isSecure ? "; Secure" : ""}`;
  }

  read({ headers }: IncomingMessage): string | undefined {
    const start = `${this.#name}=`;
    return headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(start))
      ?.slice(start.length);
  }

  write(response: ServerResponse, token: string): void {
    const seconds = SESSION_DAYS * 24 * 60 * 60;
    response.setHeader("Set-Cookie", `${this.#name}=${token}; Max-Age=${seconds}; ${this.#rules}`);
  }

  remove(response: ServerResponse): void {
    response.setHeader("Set-Cookie", `${this.#name}=; Max-Age=0; ${this.#rules}`);
  }
}
