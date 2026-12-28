import { describe, expect, it } from "vitest";
import { afterFailure, type Failure, MAX_ATTEMPTS } from "./after-failure.js";
import { costOf } from "./cost.js";

describe("after a failure", () => {
  const decide = (failure: Partial<Failure>) =>
    afterFailure({
      type: "provider_unavailable",
      retryAfterMs: null,
      attempt: 1,
      earlierInvalidAnswers: 0,
      rateLimitedMs: 0,
      msLeft: 60_000,
      ...failure,
    });

  it("waits as long as the provider asks, but never past the deadline", () => {
    const type = "rate_limited";
    expect(decide({ type, retryAfterMs: 34_000 })).toEqual({ do: "wait", ms: 34_000 });
    expect(decide({ type, retryAfterMs: 34_000, msLeft: 34_000 })).toEqual({ do: "give_up" });
    expect(decide({ type, retryAfterMs: 34_000, rateLimitedMs: 26_000 })).toEqual({
      do: "give_up",
    });
    expect(decide({ type, retryAfterMs: 0 })).toEqual({ do: "wait", ms: 1_000 });
    expect(decide({ type })).toEqual({ do: "wait", ms: 5_000 });
  });

  it.each(["timeout", "provider_unavailable", "image_unavailable"] as const)(
    "repeats %s while there is time",
    (type) => {
      expect(decide({ type })).toEqual({ do: "retry" });
      expect(decide({ type, attempt: MAX_ATTEMPTS })).toEqual({ do: "give_up" });
      // The fourth wait is 8 seconds.
      expect(decide({ type, attempt: 4, msLeft: 8_001 })).toEqual({ do: "retry" });
      expect(decide({ type, attempt: 4, msLeft: 8_000 })).toEqual({ do: "give_up" });
    },
  );

  it("asks once more after an unusable answer, whatever failed in between", () => {
    const type = "invalid_output";
    expect(decide({ type, attempt: 3 })).toEqual({ do: "retry" });
    expect(decide({ type, attempt: 4, earlierInvalidAnswers: 1 })).toEqual({ do: "give_up" });
  });

  it.each(["invalid_credentials", "unsupported_task", "content_blocked"] as const)(
    "gives up at once after %s",
    (type) => {
      expect(decide({ type })).toEqual({ do: "give_up" });
    },
  );
});

describe("cost", () => {
  const prices = { inputPriceMicros: 300_000, outputPriceMicros: 2_500_000 };

  it("is the price of both kinds of tokens, rounded up once", () => {
    expect(costOf(prices, { inputTokens: 1_000, outputTokens: 200 })).toBe(800);
    expect(costOf(prices, { inputTokens: 1, outputTokens: 1 })).toBe(3);
    expect(costOf(prices, { inputTokens: null, outputTokens: null })).toBe(0);
  });

  it("is not known without a price", () => {
    const unknown = { inputPriceMicros: null, outputPriceMicros: null };
    expect(costOf(unknown, { inputTokens: 1, outputTokens: 1 })).toBeNull();
  });
});
