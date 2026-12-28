// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { config, proxy } from "./proxy";

afterEach(() => {
  vi.unstubAllEnvs();
});

const PASSWORD = "a long pässword: with a colon";

function statusFor(authorization?: string): number {
  const headers: HeadersInit = authorization === undefined ? {} : { authorization };
  return proxy(new NextRequest("https://vie.example/api/v1/analyses", { headers })).status;
}

const basic = (text: string): string => `Basic ${Buffer.from(text).toString("base64")}`;

it("lets everyone in when VIE has no password", () => {
  vi.stubEnv("VIE_PASSWORD", "");
  expect(statusFor()).toBe(200);
});

it("lets in only the right password, with any user name", () => {
  vi.stubEnv("VIE_PASSWORD", PASSWORD);
  expect(statusFor(basic(`vie:${PASSWORD}`))).toBe(200);
  expect(statusFor(basic(`:${PASSWORD}`))).toBe(200);
  for (const wrong of [
    undefined,
    "",
    "Basic",
    `Bearer ${PASSWORD}`,
    basic(""),
    basic("vie:"),
    basic("vie"),
    basic(PASSWORD),
    basic(`vie:${PASSWORD} `),
    basic("vie:a long pässword"),
  ]) {
    expect([wrong, statusFor(wrong)]).toEqual([wrong, 401]);
  }
});

it("makes the browser ask for the password", () => {
  vi.stubEnv("VIE_PASSWORD", PASSWORD);
  const answer = proxy(new NextRequest("https://vie.example/"));
  expect(answer.headers.get("www-authenticate")).toMatch(/^Basic /);
});

it("leaves out only the signed links of photos", () => {
  const matcher = new RegExp(`^${config.matcher}$`);
  for (const path of ["/", "/status", "/api/v1/analyses", "/files", "/filesystem", "/_next/x.js"]) {
    expect([path, matcher.test(path)]).toEqual([path, true]);
  }
  expect(matcher.test("/files/organizations/1/photo.jpg")).toBe(false);
});
