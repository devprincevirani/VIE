import type { MeResponse } from "@vie/contracts";
import type { PageRule } from "../../kit/screens";

export const LOGIN = "/login";
export const SETUP = "/setup";
const START = "/";

/** What a person gets when they open a page. */
export type Decision =
  "page" | "wait" | "admin_notice" | "go_to_setup" | "go_to_login" | "go_to_next";

/** The login and the setup are only there while they are needed. */
export function decide(me: MeResponse | null, path: string, rule: PageRule | undefined): Decision {
  if (rule === "without_login") return "page";
  switch (me?.state) {
    case undefined:
      return "wait";
    case "setup_needed":
      return path === SETUP ? "page" : "go_to_setup";
    case "logged_out":
      return path === LOGIN ? "page" : "go_to_login";
    case "logged_in":
      if (path === LOGIN || path === SETUP) return "go_to_next";
      return rule === "for_admins" && me.user.role !== "admin" ? "admin_notice" : "page";
  }
}

/** The address to open, for the page that is open now. */
export function addressFor(
  decision: Extract<Decision, `go_${string}`>,
  { pathname, search, hash }: Pick<Location, "pathname" | "search" | "hash">,
): string {
  switch (decision) {
    case "go_to_setup":
      return SETUP;
    case "go_to_next":
      return safePath(new URLSearchParams(search).get("next"));
    case "go_to_login":
      return pathname === SETUP
        ? LOGIN
        : `${LOGIN}?${new URLSearchParams({ next: pathname + search + hash }).toString()}`;
  }
}

/** Only to read a path. It is no real website, so an address with another one is not a path. */
const NOWHERE = "https://vie.invalid";

/**
 * Anyone can write a link to the login with any "next", also one to a copy of VIE that steals
 * passwords. So only a path of this website is good. Everything else opens the start.
 */
export function safePath(next: string | null): string {
  if (next === null || !isPath(next)) return START;
  let url: URL;
  let decoded: string;
  try {
    url = new URL(next, NOWHERE);
    decoded = decodeURIComponent(url.pathname);
  } catch {
    return START;
  }
  // "/.//other.site" is "//other.site" after the browser has read it.
  if (url.origin !== NOWHERE || !isPath(url.pathname) || !isPath(decoded)) return START;
  if ([LOGIN, SETUP].includes(decoded.replace(/\/+$/, ""))) return START;
  return url.pathname + url.search + url.hash;
}

/** A browser reads "\" as "/", and leaves out tabs and line ends. */
const isPath = (text: string): boolean => /^\/(?!\/)[^\\\p{Cc}]*$/u.test(text);
