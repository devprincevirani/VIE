import { createHash, randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";
import { RedisConnection } from "../../infrastructure/index.js";
import { ACCOUNTS_OPTIONS, type AccountsOptions } from "./accounts-options.js";

const WAIT_MS = 15 * 60 * 1000;
/** Wrong passwords within that time, for one email address and for one internet address. */
export const MAX_ATTEMPTS = 10;
/**
 * When VIE does not know the internet address, everybody shares one count. On the computer of the
 * owner that is always so. With 10, one person who forgot their password would lock out all others.
 */
export const MAX_SHARED_ATTEMPTS = 100;

/**
 * Counts one attempt for every key, or for none of them when one has reached its limit. A full key
 * gets no new attempts, so it ends 15 minutes after its last one.
 */
const COUNT = `
local time = redis.call("TIME")
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local id, wait = ARGV[1], tonumber(ARGV[2])
for i, key in ipairs(KEYS) do
  local limit = tonumber(ARGV[2 + i])
  if redis.call("ZCARD", key) < limit then
    redis.call("ZREMRANGEBYSCORE", key, "-inf", string.format("%.0f", now - wait))
  else
    return 0
  end
end
for _, key in ipairs(KEYS) do
  redis.call("ZADD", key, string.format("%.0f", now), id)
  redis.call("PEXPIRE", key, wait)
end
return 1`;

interface Attempt {
  id: string;
  /** null when the password belongs to no person. */
  emailKey: string | null;
  addressKey: string;
}

/** Limits how often people can guess a password. */
@Injectable()
export class PasswordAttempts {
  readonly #logger = new Logger(PasswordAttempts.name);

  constructor(
    private readonly redis: RedisConnection,
    @Inject(ACCOUNTS_OPTIONS) private readonly options: Pick<AccountsOptions, "prefix">,
  ) {}

  /**
   * Runs a check of a password that gives null when it was wrong. Every attempt counts before its
   * check, so many at the same moment cannot pass the limit, and a right one is taken back.
   */
  async check<T>(
    { email, internetAddress }: { email: string | null; internetAddress: string | null },
    check: () => Promise<T | null>,
  ): Promise<T | null> {
    const attempt: Attempt = {
      id: randomUUID(),
      emailKey: email === null ? null : this.#emailKey(email),
      addressKey: this.#key(internetAddress === null ? "everyone" : `address:${internetAddress}`),
    };
    await this.#count(attempt, internetAddress === null ? MAX_SHARED_ATTEMPTS : MAX_ATTEMPTS);
    let result: T | null;
    try {
      result = await check();
    } catch (error) {
      // Such as a database that is down. Nobody learned anything about the password.
      await this.#takeBack(attempt);
      throw error;
    }
    if (result !== null) {
      await this.#change(() =>
        Promise.all([
          attempt.emailKey === null ? null : this.redis.client.del(attempt.emailKey),
          // Only this attempt. With one own account, a person could else guess for ever.
          this.redis.client.zrem(attempt.addressKey, attempt.id),
        ]),
      );
    }
    return result;
  }

  /** Lets a person try again at once. Gives false when Redis is down, and then they have to wait. */
  forget(email: string): Promise<boolean> {
    return this.#change(() => this.redis.client.del(this.#emailKey(email)));
  }

  /** Without Redis nobody can log in, because then nothing would stop a person who guesses. */
  async #count({ id, emailKey, addressKey }: Attempt, addressLimit: number): Promise<void> {
    const keys = emailKey === null ? [addressKey] : [emailKey, addressKey];
    // In the order of the keys.
    const limits = emailKey === null ? [addressLimit] : [MAX_ATTEMPTS, addressLimit];
    let isAllowed: unknown;
    try {
      isAllowed = await this.redis.client.eval(COUNT, keys.length, ...keys, id, WAIT_MS, ...limits);
    } catch (error) {
      this.#logger.warn({ err: error }, "Could not count an attempt to log in");
      throw new ProblemException("service_unavailable");
    }
    if (isAllowed !== 1) throw new ProblemException("too_many_requests");
  }

  async #takeBack({ id, emailKey, addressKey }: Attempt): Promise<void> {
    const { client } = this.redis;
    await this.#change(() =>
      Promise.all([
        emailKey === null ? null : client.zrem(emailKey, id),
        client.zrem(addressKey, id),
      ]),
    );
  }

  /** An attempt that stays by mistake is on the safe side, and ends after 15 minutes. */
  async #change(work: () => Promise<unknown>): Promise<boolean> {
    try {
      await work();
      return true;
    } catch (error) {
      this.#logger.warn({ err: error }, "Could not remove attempts to log in");
      return false;
    }
  }

  /** The hash keeps email addresses out of Redis, and every key short. */
  #emailKey(email: string): string {
    return this.#key(`email:${createHash("sha256").update(email).digest("hex")}`);
  }

  #key(name: string): string {
    return `${this.options.prefix}:login:${name}`;
  }
}
