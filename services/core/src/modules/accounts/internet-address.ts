import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";

/**
 * From which internet address a request came, or null when VIE cannot be sure.
 *
 * x-forwarded-for says it too, but it is no use here. Whoever sends a request can write anything in
 * it: the web app passes it on as it is, and Render and Cloudflare only add to the end. Which
 * place from the end is the right one depends on how many proxies Render has, and it does not say so.
 *
 * Cloudflare writes cf-connecting-ip itself, and refuses a request that already has one. All of
 * onrender.com is behind Cloudflare. Anywhere else a person could write this header too, so there
 * VIE does not read it.
 */
export function internetAddressOf(
  { headers }: IncomingMessage,
  isBehindCloudflare: boolean,
): string | null {
  const address = headers["cf-connecting-ip"];
  if (!isBehindCloudflare || typeof address !== "string") return null;
  const version = isIP(address);
  if (version === 0) return null;
  return version === 4 ? address : networkOf(address);
}

/** One person has all addresses with the same first half, so those count as one. */
function networkOf(address: string): string {
  const [start = "", end] = address.toLowerCase().split("::");
  const first = start === "" ? [] : start.split(":");
  const last = end ? end.split(":") : [];
  const zeros = end === undefined ? 0 : 8 - first.length - last.length;
  const groups = [...first, ...Array<string>(Math.max(zeros, 0)).fill("0"), ...last];
  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}
