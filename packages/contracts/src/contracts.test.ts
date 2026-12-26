import { describe, expect, it } from "vitest";
import { problemSchema, statusResponseSchema } from "./index.js";

const status = {
  status: "degraded",
  checked_at: "2026-12-26T10:00:00.000Z",
  request_id: "req-1",
  checks: [
    { name: "database", status: "working", latency_ms: 3.2 },
    { name: "redis", status: "unavailable", latency_ms: null },
  ],
};

const problem = {
  type: "about:blank",
  title: "Not found",
  status: 404,
  code: "not_found",
  detail: "There is nothing at this address.",
  request_id: "req-1",
};

describe("status contract", () => {
  it("accepts a valid answer", () => {
    expect(statusResponseSchema.parse(status)).toEqual(status);
  });

  it.each([
    ["an unknown state", { ...status, status: "fine" }],
    ["a missing request ID", { ...status, request_id: "" }],
    ["a time that is not a date", { ...status, checked_at: "yesterday" }],
    ["an unknown dependency", { ...status, checks: [{ ...status.checks[0], name: "disk" }] }],
  ])("rejects %s", (_name, value) => {
    expect(statusResponseSchema.safeParse(value).success).toBe(false);
  });
});

describe("problem contract", () => {
  it("accepts an error with and without field errors", () => {
    expect(problemSchema.safeParse(problem).success).toBe(true);
    const withFields = { ...problem, errors: [{ path: "name", message: "Required" }] };
    expect(problemSchema.safeParse(withFields).success).toBe(true);
  });

  it("rejects a success status and an unknown code", () => {
    expect(problemSchema.safeParse({ ...problem, status: 200 }).success).toBe(false);
    expect(problemSchema.safeParse({ ...problem, code: "oops" }).success).toBe(false);
  });
});
