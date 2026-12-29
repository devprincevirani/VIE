import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import { SessionCookie } from "./session-cookie.js";

const read = (cookie: SessionCookie, header?: string) =>
  cookie.read({ headers: { cookie: header } } as unknown as IncomingMessage);

function written(work: (response: ServerResponse) => void): unknown {
  let value: unknown;
  work({
    setHeader: (_name: string, text: unknown) => {
      value = text;
    },
  } as unknown as ServerResponse);
  return value;
}

describe("the cookie of a login", () => {
  const local = new SessionCookie(false);
  const secure = new SessionCookie(true);

  it("is hidden from scripts and other websites, and lasts 14 days", () => {
    expect(
      written((response) => {
        local.write(response, "abc");
      }),
    ).toBe("vie_session=abc; Max-Age=1209600; Path=/; HttpOnly; SameSite=Lax");
  });

  it("only travels over https on a VIE with a public address", () => {
    expect(
      written((response) => {
        secure.write(response, "abc");
      }),
    ).toBe("__Host-vie_session=abc; Max-Age=1209600; Path=/; HttpOnly; SameSite=Lax; Secure");
  });

  it("goes away with the same name and rules", () => {
    expect(
      written((response) => {
        secure.remove(response);
      }),
    ).toBe("__Host-vie_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure");
  });

  it("is found between other cookies, by its whole name", () => {
    expect(read(local, "theme=dark; vie_session=abc; other=1")).toBe("abc");
    expect(read(local, "my_vie_session=abc; vie_session2=def")).toBeUndefined();
    expect(read(local, undefined)).toBeUndefined();
    expect(read(secure, "vie_session=abc")).toBeUndefined();
    expect(read(secure, "__Host-vie_session=abc")).toBe("abc");
  });
});
