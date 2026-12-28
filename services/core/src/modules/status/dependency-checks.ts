import { setTimeout as delay } from "node:timers/promises";
import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import type { DependencyCheck, DependencyName } from "@vie/contracts";
import { timeLimit } from "@vie/infrastructure";
import { AiService, Database, ImageService, RedisConnection } from "../../infrastructure/index.js";

const TIMEOUT_MS = timeLimit(1_500);

@Injectable()
export class DependencyChecks implements OnApplicationBootstrap {
  readonly #logger = new Logger(DependencyChecks.name);
  readonly #unavailable = new Set<DependencyName>();

  constructor(
    private readonly database: Database,
    private readonly redis: RedisConnection,
    private readonly image: ImageService,
    private readonly ai: AiService,
  ) {}

  /** Puts a dependency that is down when Core starts in the log. */
  async onApplicationBootstrap(): Promise<void> {
    await this.run();
  }

  async run(): Promise<DependencyCheck[]> {
    const checks = await Promise.all([
      this.checkDatabase(),
      this.#check("redis", this.redis),
      this.#check("image", this.image),
      this.#check("ai", this.ai),
      this.#check("local_ai", { ping: () => this.ai.pingLocalModel() }),
    ]);
    return checks.filter(({ name }) => this.#exists(name));
  }

  checkDatabase(): Promise<DependencyCheck> {
    return this.#check("database", this.database);
  }

  /** Only the local AI can be missing. Then no answer and no log line names it. */
  #exists(name: DependencyName): boolean {
    return name !== "local_ai" || this.ai.hasLocalAi;
  }

  async #check(
    name: DependencyName,
    dependency: { ping(): Promise<void> },
  ): Promise<DependencyCheck> {
    const startedAt = performance.now();
    try {
      await withTimeout(dependency.ping());
      const latency = performance.now() - startedAt;
      if (this.#unavailable.delete(name) && this.#exists(name)) {
        this.#logger.log(`${name} is available again`);
      }
      return { name, status: "working", latency_ms: Math.round(latency * 10) / 10 };
    } catch (error) {
      // Only the change is logged, because a status page asks again every few seconds.
      if (!this.#unavailable.has(name) && this.#exists(name)) {
        this.#unavailable.add(name);
        this.#logger.warn({ err: error }, `${name} is unavailable`);
      }
      return { name, status: "unavailable", latency_ms: null };
    }
  }
}

async function withTimeout(work: Promise<void>): Promise<void> {
  const timer = new AbortController();
  const timeout = delay(TIMEOUT_MS, undefined, { signal: timer.signal }).then(() => {
    throw new Error(`No answer within ${TIMEOUT_MS} ms`);
  });
  try {
    await Promise.race([work, timeout]);
  } finally {
    timer.abort();
  }
}
