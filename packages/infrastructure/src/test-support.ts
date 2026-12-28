import { randomUUID } from "node:crypto";
import { type AddressInfo, connect, createServer, type Socket } from "node:net";
import { Logger } from "@nestjs/common";
import { loadSettings } from "@vie/service-kit";
import { type Redis } from "ioredis";
import { Client, Pool, type PoolClient } from "pg";
import { z } from "zod";
import type { Transaction, TransactionClient } from "./database.js";

/** From .env.local. Tests never use the development database. */
export const testSettings = loadSettings(
  z.object({ CORE_TEST_MIGRATION_DATABASE_URL: z.url(), REDIS_URL: z.url() }),
  process.env,
);

export interface LogLine {
  level: "log" | "warn" | "error";
  message: unknown;
  text?: string;
}

/** Returns every line that Nest's logger gets from now on in this test file. */
export function collectLogs(): LogLine[] {
  const lines: LogLine[] = [];
  const add =
    (level: LogLine["level"]) =>
    (message: unknown, ...rest: unknown[]) => {
      // Nest passes the context last, and a text after an object before it.
      const text = typeof message === "string" ? message : rest[0];
      lines.push({ level, message, ...(typeof text === "string" && { text }) });
    };
  Logger.overrideLogger({ log: add("log"), warn: add("warn"), error: add("error") });
  return lines;
}

/** Does what Prisma does for this package, on the pg driver. */
export class TestDatabase implements TransactionClient<Transaction> {
  readonly #url: string;
  readonly #schema = `infrastructure_test_${randomUUID().slice(0, 8)}`;
  readonly #pool: Pool;
  /** How long the slowest transaction was open. */
  slowestMs = 0;

  constructor() {
    this.#url = testSettings.CORE_TEST_MIGRATION_DATABASE_URL;
    if (!new URL(this.#url).pathname.endsWith("_test")) {
      throw new Error("Tests only use a database whose name ends in _test");
    }
    this.#pool = new Pool({
      connectionString: this.#url,
      options: `-c search_path=${this.#schema}`,
    });
  }

  async create(): Promise<void> {
    await this.#asOwner(`
      CREATE SCHEMA ${this.#schema};
      CREATE TABLE ${this.#schema}.outbox_messages (
        id UUID PRIMARY KEY, name TEXT NOT NULL, message JSONB NOT NULL,
        created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, sent_at TIMESTAMPTZ(3));
      CREATE TABLE ${this.#schema}.processed_messages (
        id UUID PRIMARY KEY, processed_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE ${this.#schema}.changes (message_id UUID NOT NULL, organization_id TEXT);`);
  }

  async drop(): Promise<void> {
    await this.#pool.end();
    await this.#asOwner(`DROP SCHEMA ${this.#schema} CASCADE`);
  }

  async query<Row extends object>(sql: string): Promise<Row[]> {
    return (await this.#pool.query<Row>(sql)).rows;
  }

  async $transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    const start = performance.now();
    try {
      await client.query("BEGIN");
      const result = await work(asTransaction(client));
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      this.slowestMs = Math.max(this.slowestMs, performance.now() - start);
      client.release();
    }
  }

  async #asOwner(sql: string): Promise<void> {
    const client = new Client({ connectionString: this.#url });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  }
}

function asTransaction(client: PoolClient): Transaction {
  const run = (query: TemplateStringsArray, values: unknown[]) =>
    client.query(
      query.reduce((sql, part, index) => `${sql}$${index}${part}`),
      values,
    );
  return {
    $executeRaw: async (query, ...values) => (await run(query, values)).rowCount ?? 0,
    $queryRaw: async <T>(query: TemplateStringsArray, ...values: unknown[]) =>
      (await run(query, values)).rows as T,
  };
}

/** A start of all keys that no other test and no running app uses. */
export const createPrefix = (): string => `infrastructure-test-${randomUUID().slice(0, 8)}`;

export async function removeKeys(redis: Redis, prefix: string): Promise<void> {
  for await (const keys of redis.scanStream({ match: `${prefix}:*`, count: 1_000 })) {
    if ((keys as string[]).length > 0) await redis.del(keys as string[]);
  }
}

/** The names of everything that happened in a queue, such as "added" and "duplicated". */
export async function readEvents(redis: Redis, prefix: string, queue: string): Promise<string[]> {
  const entries = await redis.xrange(`${prefix}:${queue}:events`, "-", "+");
  return entries.map(([, fields]) => fields[fields.indexOf("event") + 1] ?? "");
}

export interface RedisProxy {
  url: string;
  start(): Promise<void>;
  /** Refuses new connections and ends the open ones, as when Redis stops. */
  stop(): Promise<void>;
  /** Keeps connections open but lets nothing through, until thaw(). */
  freeze(): void;
  thaw(): void;
}

/** Passes connections on to the real Redis, so a test can take it away and bring it back. */
export async function createRedisProxy(): Promise<RedisProxy> {
  const target = new URL(testSettings.REDIS_URL);
  const sockets = new Set<Socket>();
  let frozen = false;
  const track = (socket: Socket): Socket => {
    sockets.add(socket);
    socket.on("error", () => socket.destroy());
    socket.on("close", () => sockets.delete(socket));
    return socket;
  };
  const server = createServer((socket) => {
    const upstream = track(connect(Number(target.port), target.hostname));
    track(socket).pipe(upstream).pipe(socket);
    socket.on("close", () => upstream.destroy());
    if (frozen) for (const each of sockets) each.pause();
  });
  const listen = (port: number): Promise<void> =>
    new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", resolve);
    });

  await listen(0);
  const { port } = server.address() as AddressInfo;
  const url = new URL(target);
  url.host = `127.0.0.1:${port}`;
  return {
    url: url.href,
    start: () => listen(port),
    stop: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
        for (const socket of sockets) socket.destroy();
      }),
    freeze: () => {
      frozen = true;
      for (const socket of sockets) socket.pause();
    },
    thaw: () => {
      frozen = false;
      for (const socket of sockets) socket.resume();
    },
  };
}
