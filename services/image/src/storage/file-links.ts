import { createHmac, timingSafeEqual } from "node:crypto";

/** What a signed link allows. */
export interface FileLink {
  method: "GET" | "PUT";
  key: string;
  /** In seconds since 1970. */
  expiresAt: number;
  /** Only for uploads. */
  maxBytes: number | null;
}

const PATH = "/files/";

function sign(secret: string, { method, key, expiresAt, maxBytes }: FileLink): Buffer {
  const text = JSON.stringify(["file-link", method, key, expiresAt, maxBytes]);
  return createHmac("sha256", secret).update(text).digest();
}

export function createFileLink(secret: string, link: FileLink): string {
  const query = new URLSearchParams({
    expires: String(link.expiresAt),
    ...(link.maxBytes !== null && { max_bytes: String(link.maxBytes) }),
    signature: sign(secret, link).toString("base64url"),
  });
  return `${PATH}${link.key}?${query.toString()}`;
}

/** Returns null for a link that was changed, is too old, or is for another method. */
export function readFileLink(
  secret: string,
  method: FileLink["method"],
  url: string,
): FileLink | null {
  const [path = "", query] = url.split("?", 2);
  const values = new URLSearchParams(query);
  const maxBytes = values.get("max_bytes");
  const link: FileLink = {
    method,
    key: path.slice(PATH.length),
    expiresAt: Number(values.get("expires")),
    maxBytes: maxBytes === null ? null : Number(maxBytes),
  };
  const given = Buffer.from(values.get("signature") ?? "", "base64url");
  const expected = sign(secret, link);
  const isValid = given.length === expected.length && timingSafeEqual(given, expected);
  return isValid && link.expiresAt > Date.now() / 1000 ? link : null;
}
