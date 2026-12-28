import { isIP } from "node:net";

/** Names that only mean something inside this computer or its network. */
const PRIVATE_NAME = /(^|\.)(localhost|local|internal|lan|home|arpa)$/;

/**
 * The address of a platform in one spelling, or why it cannot be used. Only https, because the key
 * and the photo travel to it, and so that nobody can make VIE call the parts inside its own network.
 */
export function readAddress(text: string): { url: string } | { problem: string } {
  const url = URL.parse(text.includes("://") ? text : `https://${text}`);
  if (!url) return { problem: "This is not an address. It looks like https://example.com/v1." };
  if (url.protocol !== "https:") return { problem: "The address must start with https://." };
  // A name may end with a dot, which changes nothing.
  const hostname = url.hostname.replace(/\.+$/, "");
  // The colon and brackets belong to an IPv6 address.
  const isNumber = isIP(hostname) !== 0 || hostname.startsWith("[");
  if (isNumber || !hostname.includes(".") || PRIVATE_NAME.test(hostname)) {
    return { problem: "Use the public name of the platform, such as openrouter.ai." };
  }
  if (url.username || url.password || url.search || url.hash) {
    return { problem: "Leave out everything after the path, and any user name or password." };
  }
  const path = url.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
  return { url: `${url.origin}${path}` };
}
