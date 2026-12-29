import { randomUUID } from "node:crypto";
import { Logger } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RedisConnection } from "../../infrastructure/index.js";
import { deleteKeys, testSettings, withPort } from "../../test-support.js";
import { MAX_ATTEMPTS, MAX_SHARED_ATTEMPTS, PasswordAttempts } from "./password-attempts.js";

// A warning about Redis is expected here.
Logger.overrideLogger(false);
const prefix = `test-attempts-${randomUUID()}`;
const redis = new RedisConnection(testSettings.REDIS_URL);
const attempts = new PasswordAttempts(redis, { prefix });
const MINUTES = 60_000;

let email: string;

beforeAll(() => redis.onModuleInit());
beforeEach(async () => {
  email = `${randomUUID()}@example.com`;
  await deleteKeys(prefix);
});
afterAll(async () => {
  redis.onApplicationShutdown();
  await deleteKeys(prefix);
});

/** "right", "wrong", or the code of the problem. */
async function guess(
  isRight: boolean,
  { who = email, internetAddress = null as string | null } = {},
): Promise<string> {
  try {
    const result = await attempts.check({ email: who, internetAddress }, () =>
      Promise.resolve(isRight || null),
    );
    return result ? "right" : "wrong";
  } catch (error) {
    if (error instanceof ProblemException) return error.code;
    throw error;
  }
}

const times = async (count: number, work: () => Promise<string>) => {
  const results: string[] = [];
  for (let index = 0; index < count; index++) results.push(await work());
  return new Set(results);
};
const emailKey = async (): Promise<string> => {
  const [key] = await redis.client.keys(`${prefix}:login:email:*`);
  if (key === undefined) throw new Error("No email address has a wrong password");
  return key;
};

describe("one email address", () => {
  it("waits 15 minutes after 10 wrong passwords, also for the right one", async () => {
    expect(await times(MAX_ATTEMPTS, () => guess(false))).toEqual(new Set(["wrong"]));
    expect(await guess(true)).toBe("too_many_requests");
    const key = await emailKey();
    const wait = await redis.client.pttl(key);
    expect(wait).toBeGreaterThan(14 * MINUTES);
    expect(wait).toBeLessThanOrEqual(15 * MINUTES);
    // Trying again does not make it longer.
    await redis.client.pexpire(key, 1_000);
    expect(await guess(false)).toBe("too_many_requests");
    expect(await redis.client.pttl(key)).toBeLessThanOrEqual(1_000);
    // It never has the address itself.
    expect(key).not.toContain("example.com");
  });

  it("does not stop another one", async () => {
    await times(MAX_ATTEMPTS, () => guess(false));
    expect(await guess(true, { who: "someone-else@example.com" })).toBe("right");
  });

  it("starts again after the right password", async () => {
    for (let round = 0; round < 2; round++) {
      expect(await times(MAX_ATTEMPTS - 1, () => guess(false))).toEqual(new Set(["wrong"]));
      expect(await guess(true)).toBe("right");
    }
  });

  it("forgets what was longer ago than 15 minutes", async () => {
    await guess(false);
    const key = await emailKey();
    const old = Date.now() - 16 * MINUTES;
    for (let index = 0; index < 8; index++) await redis.client.zadd(key, old, `old-${index}`);
    expect(await guess(false)).toBe("wrong");
    expect(await redis.client.zcard(key)).toBe(2);
  });

  it("cannot be guessed faster with many tries at once", async () => {
    const results = await Promise.all(Array.from({ length: 40 }, () => guess(false)));
    expect(results.filter((result) => result === "wrong")).toHaveLength(MAX_ATTEMPTS);
    expect(results.filter((result) => result === "too_many_requests")).toHaveLength(30);
  });

  it("can try again at once after forget()", async () => {
    await times(MAX_ATTEMPTS, () => guess(false));
    expect(await attempts.forget(email)).toBe(true);
    expect(await guess(true)).toBe("right");
  });
});

describe("one internet address", () => {
  const anyone = (internetAddress: string | null) => () =>
    guess(false, { who: `${randomUUID()}@example.com`, internetAddress });

  it("waits after 10 wrong passwords for any email address", async () => {
    await times(MAX_ATTEMPTS, anyone("203.0.113.1"));
    expect(await guess(true, { internetAddress: "203.0.113.1" })).toBe("too_many_requests");
    expect(await guess(true, { internetAddress: "203.0.113.2" })).toBe("right");
  });

  it("does not start again when a person logs in with their own account", async () => {
    const internetAddress = "203.0.113.3";
    await times(MAX_ATTEMPTS - 1, anyone(internetAddress));
    // A right password does not count, however often.
    expect(await times(5, () => guess(true, { internetAddress }))).toEqual(new Set(["right"]));
    expect(await anyone(internetAddress)()).toBe("wrong");
    expect(await guess(true, { internetAddress })).toBe("too_many_requests");
  });

  it("has a higher limit when it is unknown, because then all people share it", async () => {
    await times(MAX_ATTEMPTS, () => guess(false));
    expect(await times(MAX_SHARED_ATTEMPTS - MAX_ATTEMPTS, anyone(null))).toEqual(
      new Set(["wrong"]),
    );
    expect(await anyone(null)()).toBe("too_many_requests");
  });
});

describe("problems", () => {
  it("do not count as a wrong password", async () => {
    for (let index = 0; index < MAX_ATTEMPTS + 1; index++) {
      await expect(
        attempts.check({ email, internetAddress: "203.0.113.4" }, () =>
          Promise.reject(new Error("The database is down")),
        ),
      ).rejects.toThrow("The database is down");
    }
    expect(await guess(true, { internetAddress: "203.0.113.4" })).toBe("right");
  });

  it("with Redis stop every login, because nothing would count", async () => {
    const down = new RedisConnection(withPort(testSettings.REDIS_URL, 1));
    await down.onModuleInit();
    const without = new PasswordAttempts(down, { prefix });
    let hasChecked = false;
    const login = without.check({ email, internetAddress: null }, () => {
      hasChecked = true;
      return Promise.resolve(true);
    });
    await expect(login).rejects.toMatchObject({ code: "service_unavailable" });
    expect(hasChecked).toBe(false);
    expect(await without.forget(email)).toBe(false);
    down.onApplicationShutdown();
  });
});
