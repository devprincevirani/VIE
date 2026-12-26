import { type AddressInfo, connect, createServer, type Socket } from "node:net";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { loadSettings } from "@vie/service-kit";
import { Redis } from "ioredis";
import { z } from "zod";
import { createApp } from "./app.js";
import type { AppOptions } from "./app.module.js";

/** From .env.local. Tests never use the development database. */
export const testSettings = loadSettings(
  z.object({
    CORE_TEST_DATABASE_URL: z.url(),
    CORE_TEST_MIGRATION_DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
  }),
  process.env,
);

export type LogLine = Record<string, unknown> & { msg?: string };
/** Every line logged in this test file. The logger is shared by all apps in one process. */
export const logLines: LogLine[] = [];

export interface RunningCore {
  app: NestExpressApplication;
  url: string;
}

export const TEST_SECRET = "only-for-tests-".repeat(3);

export function testOptions(options: Partial<AppOptions> = {}): AppOptions {
  return {
    LOG_LEVEL: "info",
    CORE_DATABASE_URL: testSettings.CORE_TEST_DATABASE_URL,
    CORE_DATABASE_POOL_SIZE: 10,
    REDIS_URL: testSettings.REDIS_URL,
    // Nothing listens on port 1.
    IMAGE_URL: "http://127.0.0.1:1",
    AI_URL: "http://127.0.0.1:1",
    INTERNAL_AUTH_SECRET: TEST_SECRET,
    logDestination: {
      write(line) {
        logLines.push(JSON.parse(line) as LogLine);
      },
    },
    ...options,
  };
}

/** Starts Core on a free port, with PostgreSQL and Redis working unless told otherwise. */
export async function startCore(options: Partial<AppOptions> = {}): Promise<RunningCore> {
  const app = await createApp(testOptions(options));
  await app.listen(0, "127.0.0.1");
  return { app, url: await app.getUrl() };
}

/** Removes what a test with its own prefix left in Redis. */
export async function deleteKeys(prefix: string): Promise<void> {
  const redis = new Redis(testSettings.REDIS_URL);
  const keys = await redis.keys(`${prefix}:*`);
  if (keys.length > 0) await redis.del(keys);
  await redis.quit();
}

/** Points a connection address at another port on this computer. */
export function withPort(url: string, port: number): string {
  const changed = new URL(url);
  changed.host = `127.0.0.1:${port}`;
  return changed.href;
}

export interface FakeDependency {
  port: number;
  start(): Promise<void>;
  stop(): Promise<void>;
  /** Keeps connections open but lets nothing through, until thaw(). */
  freeze(): void;
  thaw(): void;
  /** Lets nothing through the connections that are open now. New ones work. */
  freezeOpenConnections(): void;
}

/** Accepts connections and never answers. */
export function createSilentServer(): Promise<FakeDependency> {
  return createFakeDependency(() => undefined);
}

/** Passes connections on to the real dependency, so a test can take it away and bring it back. */
export function createProxy(url: string): Promise<FakeDependency> {
  return createFakeDependency((socket, track) => {
    socket.pipe(connectTo(url, track)).pipe(socket);
  });
}

/** The real Redis, except that it always says that it is still loading its data from disk. */
export function createLoadingRedis(url: string): Promise<FakeDependency> {
  return createFakeDependency((socket, track) => {
    const upstream = connectTo(url, track).setEncoding("latin1");
    socket.pipe(upstream);
    upstream.on("data", (text: string) => {
      socket.write(text.replace("loading:0", "loading:1"), "latin1");
    });
  });
}

function connectTo(url: string, track: (socket: Socket) => void): Socket {
  const { hostname, port } = new URL(url);
  const upstream = connect(Number(port), hostname);
  track(upstream);
  return upstream;
}

async function createFakeDependency(
  onConnection: (socket: Socket, track: (socket: Socket) => void) => void,
): Promise<FakeDependency> {
  const sockets = new Set<Socket>();
  let frozen = false;
  const track = (socket: Socket): void => {
    sockets.add(socket);
    socket.on("error", () => socket.destroy());
    socket.on("close", () => sockets.delete(socket));
  };
  const server = createServer((socket) => {
    track(socket);
    onConnection(socket, track);
    if (frozen) for (const each of sockets) each.pause();
  });
  const listen = (port: number): Promise<void> =>
    new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", resolve);
    });

  await listen(0);
  const { port } = server.address() as AddressInfo;
  return {
    port,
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
    freezeOpenConnections: () => {
      for (const socket of sockets) socket.pause();
    },
    thaw: () => {
      frozen = false;
      for (const socket of sockets) socket.resume();
    },
  };
}
