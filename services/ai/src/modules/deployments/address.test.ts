import { describe, expect, it } from "vitest";
import { readAddress } from "./address.js";

describe("the address of a platform", () => {
  it.each([
    ["https://openrouter.ai/api/v1", "https://openrouter.ai/api/v1"],
    [" openrouter.ai/api/v1/ ".trim(), "https://openrouter.ai/api/v1"],
    ["https://API.example.com:8443/v1/chat/completions", "https://api.example.com:8443/v1"],
    ["https://example.com", "https://example.com"],
  ])("%s becomes %s", (text, url) => {
    expect(readAddress(text)).toEqual({ url });
  });

  it.each([
    "",
    "not an address",
    "http://example.com/v1",
    "ftp://example.com",
    "https://localhost/v1",
    "https://localhost./v1",
    "https://core:4000",
    "https://host.docker.internal:11434",
    "https://metadata.google.internal",
    "https://printer.local",
    "https://127.0.0.1/v1",
    "https://2130706433/v1",
    "https://0x7f.1/v1",
    "https://192.168.1.5",
    "https://8.8.8.8",
    "https://[::1]/v1",
    "https://user:password@example.com/v1",
    "https://example.com/v1?key=1",
    "https://example.com/v1#here",
  ])("%s is refused with a reason", (text) => {
    expect(readAddress(text)).toHaveProperty("problem");
  });
});
