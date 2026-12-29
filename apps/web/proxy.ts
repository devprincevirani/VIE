import { createHash, timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Asks for one password before the login, for a VIE that people open through the internet. So a
 * stranger never sees the login, and cannot make the first account of a new VIE. Without
 * VIE_PASSWORD, as on a person's own computer, this does nothing.
 */
export function proxy(request: NextRequest): NextResponse {
  const password = process.env.VIE_PASSWORD;
  if (!password || isRight(password, request.headers.get("authorization"))) {
    return NextResponse.next();
  }
  return new NextResponse("This VIE needs a password.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="VIE", charset="UTF-8"',
      "Cache-Control": "no-store",
    },
  });
}

/** Photos have signed links that expire. And the proxy would keep a large upload in memory. */
export const config = { matcher: "/((?!files/).*)" };

/** Any user name is fine. */
function isRight(password: string, header: string | null): boolean {
  const [scheme, value = ""] = (header ?? "").split(" ", 2);
  if (scheme?.toLowerCase() !== "basic") return false;
  const given = Buffer.from(value, "base64").toString("utf8").split(":").slice(1).join(":");
  // Two hashes have the same length, and comparing them always takes the same time.
  return timingSafeEqual(hash(given), hash(password));
}

const hash = (text: string): Buffer => createHash("sha256").update(text).digest();
