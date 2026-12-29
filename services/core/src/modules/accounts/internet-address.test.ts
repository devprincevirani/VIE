import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { internetAddressOf } from "./internet-address.js";

const from = (headers: Record<string, string>, isBehindCloudflare = true) =>
  internetAddressOf({ headers } as unknown as IncomingMessage, isBehindCloudflare);

describe("the internet address of a request", () => {
  it("comes from Cloudflare, and never from what the browser says", () => {
    expect(from({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4" })).toBe(
      "203.0.113.7",
    );
    expect(from({ "x-forwarded-for": "1.2.3.4", "true-client-ip": "1.2.3.4" })).toBeNull();
  });

  it("is unknown without Cloudflare, where anyone can write this header", () => {
    expect(from({ "cf-connecting-ip": "203.0.113.7" }, false)).toBeNull();
  });

  it.each(["", "somewhere", "203.0.113.7, 1.2.3.4", "203.0.113.7:80"])(
    "is unknown when the header has %j",
    (value) => {
      expect(from({ "cf-connecting-ip": value })).toBeNull();
    },
  );

  it.each([
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
    ["2001:0DB8:0001:0002::1", "2001:db8:1:2"],
    ["2001:db8::9", "2001:db8:0:0"],
    ["2001:db8:1::5:6:7", "2001:db8:1:0"],
    ["::1", "0:0:0:0"],
  ])("counts %s as its network %s, because one person has all of it", (address, network) => {
    expect(from({ "cf-connecting-ip": address })).toBe(network);
  });
});
