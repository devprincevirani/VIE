import { request } from "node:http";
import { connect } from "node:net";
import {
  PROBLEM_CONTENT_TYPE,
  problemSchema,
  type StatusResponse,
  statusResponseSchema,
} from "@vie/contracts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { AppOptions } from "./app.module.js";
import { type FakeServices, startFakeServices } from "./fake-services.js";
import { RedisConnection } from "./infrastructure/index.js";
import { coreSettingsSchema } from "./settings.js";
import {
  createLoadingRedis,
  createProxy,
  createSilentServer,
  type FakeDependency,
  logLines,
  type RunningCore,
  startCore,
  TEST_SECRET,
  testSettings,
  withPort,
} from "./test-support.js";

const { CORE_TEST_DATABASE_URL: databaseUrl, REDIS_URL: redisUrl } = testSettings;
/** Nothing listens on port 1. */
const closedDatabase = { CORE_DATABASE_URL: withPort(databaseUrl, 1) };
const closedRedis = { REDIS_URL: withPort(redisUrl, 1) };

const cleanups: (() => Promise<unknown>)[] = [];
/** The Image and AI services. */
let services: FakeServices;

beforeAll(async () => {
  services = await startFakeServices(TEST_SECRET);
});
afterAll(() => services.stop());

beforeEach(() => {
  services.problem = null;
  logLines.length = 0;
});

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function start(options?: Partial<AppOptions>): Promise<RunningCore> {
  const core = await startCore({ IMAGE_URL: services.url, AI_URL: services.url, ...options });
  cleanups.push(() => core.app.close());
  return core;
}

async function use(dependency: Promise<FakeDependency>): Promise<FakeDependency> {
  const started = await dependency;
  cleanups.push(() => started.stop());
  return started;
}

async function getStatus(url: string): Promise<StatusResponse> {
  const response = await fetch(`${url}/api/v1/status`);
  expect(response.status).toBe(200);
  return statusResponseSchema.parse(await response.json());
}

function summarize(status: StatusResponse): Record<string, string> {
  const checks = status.checks.map((check) => [check.name, check.status] as const);
  return { status: status.status, ...Object.fromEntries(checks) };
}

describe("with everything working", () => {
  it("reports working, and repeats the request ID", async () => {
    const { url } = await start();
    const response = await fetch(`${url}/api/v1/status`, { headers: { "x-request-id": "web-1" } });
    const status = statusResponseSchema.parse(await response.json());
    expect(summarize(status)).toEqual({
      status: "working",
      database: "working",
      redis: "working",
      image: "working",
      ai: "working",
      local_ai: "working",
    });
    expect(status.checks.every((check) => check.latency_ms !== null)).toBe(true);
    expect(status.request_id).toBe("web-1");
    expect(response.headers.get("x-request-id")).toBe("web-1");
  });

  it("is live and ready", async () => {
    const { url } = await start();
    expect((await fetch(`${url}/health/live`)).status).toBe(200);
    expect((await fetch(`${url}/health/ready`)).status).toBe(200);
  });

  it("answers an unknown address with the Problem format", async () => {
    const { url } = await start();
    for (const path of ["/", "/api/v1/nothing", "/health/nothing", "/api/docs/nothing"]) {
      const response = await fetch(url + path);
      expect(response.headers.get("content-type")).toContain(PROBLEM_CONTENT_TYPE);
      expect(problemSchema.parse(await response.json())).toMatchObject({
        code: "not_found",
        request_id: response.headers.get("x-request-id"),
      });
    }
  });
});

describe("other websites", () => {
  /** fetch() does not allow these headers, so use the plain HTTP client. */
  const statusWith = (url: string, headers: Record<string, string>): Promise<number | undefined> =>
    new Promise((resolve, reject) => {
      request(`${url}/api/v1/status`, { headers }, (response) => {
        response.resume();
        resolve(response.statusCode);
      })
        .on("error", reject)
        .end();
    });

  it("cannot use VIE through the browser of a person", async () => {
    const { url } = await start();
    for (const headers of [
      { host: "evil.example:3001" },
      { host: "localhost.evil.example:3001" },
      { host: "core:4000", "x-forwarded-host": "evil.example:3001" },
      { host: "evil.example:4000", "x-forwarded-host": "localhost:3001" },
      { host: "core:4000", "x-forwarded-host": "localhost:3001, evil.example" },
      { host: "localhost:3001", "sec-fetch-site": "cross-site" },
      { host: "localhost:3001", "sec-fetch-site": "same-site" },
      { host: "localhost:3001", origin: "https://evil.example" },
      { host: "localhost:3001", origin: "null" },
    ]) {
      expect([headers, await statusWith(url, headers)]).toEqual([headers, 401]);
    }
  });

  it("do not stop the web app, the API documentation or a script", async () => {
    const { url } = await start();
    for (const headers of [
      { host: "core:4000", "x-forwarded-host": "localhost:3001", "sec-fetch-site": "same-origin" },
      { host: "127.0.0.1:4000", "x-forwarded-host": "127.0.0.1:3101" },
      { host: "localhost:4000", "sec-fetch-site": "none" },
      { host: "core:4000", "x-forwarded-host": "localhost:3001", origin: "http://localhost:3001" },
      { host: "[::1]:4000" },
    ]) {
      expect([headers, await statusWith(url, headers)]).toEqual([headers, 200]);
    }
  });

  it("cannot use a VIE that has a public address either", async () => {
    const { url } = await start({ CORE_PUBLIC_HOST: "vie.example" });
    const own = { host: "127.0.0.1:4000", "x-forwarded-host": "vie.example" };
    for (const [headers, expected] of [
      [{ ...own, origin: "https://vie.example", "sec-fetch-site": "same-origin" }, 200],
      [{ ...own, "sec-fetch-site": "cross-site" }, 401],
      [{ ...own, origin: "https://evil.example" }, 401],
      [{ ...own, "x-forwarded-host": "evil.example" }, 401],
    ] as const) {
      expect([headers, await statusWith(url, headers)]).toEqual([headers, expected]);
    }
  });
});

describe("with a dependency down", () => {
  it("asks to try again later when a request needs the database", async () => {
    const { url } = await start(closedDatabase);
    // Only a request with a cookie needs the database. Without one, the answer is always "log in".
    const headers = { cookie: "vie_session=anything" };
    const response = await fetch(`${url}/api/v1/analyses`, { headers });
    expect(problemSchema.parse(await response.json())).toMatchObject({
      status: 503,
      code: "service_unavailable",
    });
  });

  it.each([
    ["database", closedDatabase, { database: "unavailable", redis: "working" }],
    ["redis", closedRedis, { database: "working", redis: "unavailable" }],
  ])("starts without the %s and says so", async (name, options, expected) => {
    const { url } = await start(options);
    const status = await getStatus(url);
    expect(summarize(status)).toMatchObject({ status: "degraded", ...expected });
    expect(status.checks.find((check) => check.name === name)?.latency_ms).toBeNull();
    expect((await fetch(`${url}/health/live`)).status).toBe(200);
  });

  it("says when Image and AI answer with an error or not at all, and stays ready", async () => {
    const { url } = await start({ IMAGE_URL: "http://127.0.0.1:1" });
    services.problem = { status: 503, code: "service_unavailable", detail: "No database." };
    expect(summarize(await getStatus(url))).toEqual({
      status: "degraded",
      database: "working",
      redis: "working",
      image: "unavailable",
      ai: "unavailable",
      local_ai: "unavailable",
    });
    expect((await fetch(`${url}/health/ready`)).status).toBe(200);
  });

  it("tells the local AI apart from the AI service", async () => {
    const { url } = await start();
    const [local] = services.aiModels;
    if (!local) throw new Error("There is no local AI");
    Object.assign(local, { available: false, unavailable_reason: "starting" });
    try {
      expect(summarize(await getStatus(url))).toMatchObject({
        status: "degraded",
        ai: "working",
        local_ai: "unavailable",
      });
    } finally {
      Object.assign(local, { available: true, unavailable_reason: null });
    }
  });

  it("does not name a local AI that this VIE does not have", async () => {
    const saved = services.aiModels.splice(0);
    try {
      const { url } = await start();
      const working = { database: "working", redis: "working", image: "working", ai: "working" };
      expect(summarize(await getStatus(url))).toEqual({ status: "working", ...working });

      // The AI service cannot say it again now, but its last answer still counts.
      services.problem = { status: 503, code: "service_unavailable", detail: "No database." };
      expect(summarize(await getStatus(url))).toEqual({
        status: "degraded",
        ...working,
        image: "unavailable",
        ai: "unavailable",
      });
      expect(logLines.filter(({ msg }) => msg?.startsWith("local_ai"))).toEqual([]);
    } finally {
      services.aiModels.push(...saved);
    }
  });

  it("is not ready without the database", async () => {
    const { url } = await start(closedDatabase);
    const ready = await fetch(`${url}/health/ready`);
    expect(ready.status).toBe(503);
    expect(problemSchema.parse(await ready.json())).toMatchObject({
      code: "service_unavailable",
      detail: "Unavailable: database.",
    });
  });

  it("stays ready without Redis, and does not wait for it", async () => {
    const { port } = await use(createSilentServer());
    const { url } = await start({ REDIS_URL: withPort(redisUrl, port) });
    const startedAt = performance.now();
    expect((await fetch(`${url}/health/ready`)).status).toBe(200);
    expect(performance.now() - startedAt).toBeLessThan(1_000);
  });

  it("answers in time when a dependency accepts connections but stays silent", async () => {
    const { port } = await use(createSilentServer());
    const { url } = await start({
      CORE_DATABASE_URL: withPort(databaseUrl, port),
      REDIS_URL: withPort(redisUrl, port),
    });
    const startedAt = performance.now();
    const statuses = await Promise.all([getStatus(url), getStatus(url), getStatus(url)]);
    expect(performance.now() - startedAt).toBeLessThan(2_000);
    for (const status of statuses) {
      expect(summarize(status)).toMatchObject({
        status: "degraded",
        database: "unavailable",
        redis: "unavailable",
      });
    }
  }, 10_000);

  it("answers in time when open connections go silent, and recovers", async () => {
    const database = await use(createProxy(databaseUrl));
    const redis = await use(createProxy(redisUrl));
    const { url } = await start({
      CORE_DATABASE_URL: withPort(databaseUrl, database.port),
      REDIS_URL: withPort(redisUrl, redis.port),
    });
    expect((await getStatus(url)).status).toBe("working");

    database.freeze();
    redis.freeze();
    const startedAt = performance.now();
    expect(summarize(await getStatus(url))).toMatchObject({
      status: "degraded",
      database: "unavailable",
      redis: "unavailable",
    });
    expect(performance.now() - startedAt).toBeLessThan(2_000);

    database.thaw();
    redis.thaw();
    await vi.waitFor(
      async () => {
        expect((await getStatus(url)).status).toBe("working");
      },
      { timeout: 5_000 },
    );
  }, 10_000);

  it("replaces connections that went silent for good", async () => {
    const database = await use(createProxy(databaseUrl));
    const redis = await use(createProxy(redisUrl));
    const { url } = await start({
      CORE_DATABASE_URL: withPort(databaseUrl, database.port),
      REDIS_URL: withPort(redisUrl, redis.port),
    });
    expect((await getStatus(url)).status).toBe("working");

    database.freezeOpenConnections();
    redis.freezeOpenConnections();
    expect((await getStatus(url)).status).toBe("degraded");
    await vi.waitFor(
      async () => {
        expect((await getStatus(url)).status).toBe("working");
      },
      { timeout: 8_000 },
    );
  }, 12_000);

  it("starts while Redis is still loading its data", async () => {
    const { port } = await use(createLoadingRedis(redisUrl));
    const startedAt = performance.now();
    const { url } = await start({ REDIS_URL: withPort(redisUrl, port) });
    expect(performance.now() - startedAt).toBeLessThan(3_000);
    expect(summarize(await getStatus(url))).toMatchObject({
      database: "working",
      redis: "unavailable",
    });
  });

  it("recovers without a restart, and logs each change once", async () => {
    const database = await use(createProxy(databaseUrl));
    const redis = await use(createProxy(redisUrl));
    await Promise.all([database.stop(), redis.stop()]);
    const { url } = await start({
      CORE_DATABASE_URL: withPort(databaseUrl, database.port),
      REDIS_URL: withPort(redisUrl, redis.port),
    });
    const waitFor = (expected: string): Promise<void> =>
      vi.waitFor(
        async () => {
          const { status, database, redis } = summarize(await getStatus(url));
          expect([database, redis]).toEqual([expected, expected]);
          expect(status).toBe(expected === "working" ? "working" : "degraded");
        },
        { timeout: 5_000, interval: 50 },
      );

    for (let poll = 0; poll < 10; poll++) await waitFor("unavailable");
    await Promise.all([database.start(), redis.start()]);
    await waitFor("working");
    await Promise.all([database.stop(), redis.stop()]);
    for (let poll = 0; poll < 10; poll++) await waitFor("unavailable");

    const messages = logLines.map((line) => line.msg);
    for (const name of ["database", "redis"]) {
      expect(messages.filter((message) => message?.startsWith(name))).toEqual([
        `${name} is unavailable`,
        `${name} is available again`,
        `${name} is unavailable`,
      ]);
    }
    expect(logLines.filter((line) => line.level === "error")).toEqual([]);
  });
});

describe("settings", () => {
  const valid = {
    CORE_DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    IMAGE_URL: "http://127.0.0.1:4001",
    AI_URL: "http://127.0.0.1:4002",
    INTERNAL_AUTH_SECRET: TEST_SECRET,
  };

  it("allow 10 database connections unless told otherwise, and at least 1", () => {
    const parse = (size?: string) =>
      coreSettingsSchema.safeParse({ ...valid, CORE_DATABASE_POOL_SIZE: size });
    expect(parse().data?.CORE_DATABASE_POOL_SIZE).toBe(10);
    expect(parse("3").data?.CORE_DATABASE_POOL_SIZE).toBe(3);
    for (const size of ["0", "2.5", "many"]) expect(parse(size).success).toBe(false);
  });

  it("accept a password with a special character that is written as a code", () => {
    const settings = { ...valid, REDIS_URL: "redis://user:50%25@127.0.0.1:6380" };
    expect(coreSettingsSchema.safeParse(settings).success).toBe(true);
  });

  it("refuse a public address without a password for the first start", () => {
    const parse = (more: Record<string, string>) =>
      coreSettingsSchema.safeParse({ ...valid, CORE_PUBLIC_HOST: "vie.example", ...more });
    for (const more of [{}, { CORE_SETUP_PASSWORD: "too short" }]) {
      expect(parse(more).error?.issues.map(({ path }) => path)).toEqual([["CORE_SETUP_PASSWORD"]]);
    }
    expect(parse({ CORE_SETUP_PASSWORD: "x".repeat(16) }).success).toBe(true);
  });

  it.each(["CORE_DATABASE_URL", "REDIS_URL"] as const)(
    "name %s when its password has a raw %%, without showing it",
    (name) => {
      const settings = { ...valid, [name]: valid[name].replace(/\/\/.*@|\/\//, "//user:leak%zz@") };
      const { error } = coreSettingsSchema.safeParse(settings);
      expect(error?.issues.map(({ path }) => path)).toEqual([[name]]);
      expect(JSON.stringify(error?.issues)).not.toContain("leak");
    },
  );
});

describe("documentation", () => {
  const schemaPart = z.object({ schema: z.unknown() });
  const documentSchema = z.object({
    paths: z.object({
      "/api/v1/status": z.object({
        get: z.object({
          responses: z.object({
            200: z.object({ content: z.object({ "application/json": schemaPart }) }),
            default: z.object({ content: z.object({ [PROBLEM_CONTENT_TYPE]: schemaPart }) }),
          }),
        }),
      }),
    }),
  });

  it("describes the same answers as the contracts", async () => {
    const { url } = await start();
    const document: unknown = await (await fetch(`${url}/api/docs-json`)).json();
    const { responses } = documentSchema.parse(document).paths["/api/v1/status"].get;
    const toOpenApi = (schema: z.ZodType): unknown =>
      JSON.parse(JSON.stringify(z.toJSONSchema(schema, { target: "openapi-3.0" })));

    expect(responses[200].content["application/json"].schema).toEqual(
      toOpenApi(statusResponseSchema),
    );
    expect(responses.default.content[PROBLEM_CONTENT_TYPE].schema).toEqual(
      toOpenApi(problemSchema),
    );
  });

  it("lists every address", async () => {
    const { url } = await start();
    const document = z
      .object({ paths: z.record(z.string(), z.record(z.string(), z.unknown())) })
      .parse(await (await fetch(`${url}/api/docs-json`)).json());
    const routes = Object.entries(document.paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method} ${path.replace("/api/v1", "")}`),
    );
    expect(routes.sort()).toEqual([
      "delete /ai-models/{id}",
      "delete /images/{id}",
      "delete /recognition-profiles/{id}",
      "get /ai-models",
      "get /ai-models/{id}/available",
      "get /analyses",
      "get /analyses/{id}",
      "get /auth/me",
      "get /images/{id}",
      "get /recognition-profiles",
      "get /recognition-profiles/{id}",
      "get /status",
      "get /users",
      "patch /ai-models/{id}",
      "patch /recognition-profiles/{id}",
      "patch /users/{id}",
      "post /ai-models",
      "post /ai-models/available",
      "post /analyses",
      "post /auth/login",
      "post /auth/logout",
      "post /auth/password",
      "post /auth/setup",
      "post /images",
      "post /images/{id}/complete",
      "post /recognition-profiles",
      "post /recognition-profiles/{id}/rollback",
      "post /users",
      "put /ai-models/active",
    ]);
  });

  it("has a page for people, and leaves out the health checks", async () => {
    const { url } = await start();
    const page = await fetch(`${url}/api/docs`);
    expect(page.status).toBe(200);
    expect(page.headers.get("x-frame-options")).toBe("DENY");
    expect(page.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await page.text()).toContain("VIE API");
    expect(await (await fetch(`${url}/api/docs-json`)).text()).not.toContain("/health/");
  });

  it("is not on the internet", async () => {
    const { url } = await start({ CORE_PUBLIC_HOST: "vie.example" });
    for (const path of ["/api/docs", "/api/docs/", "/api/docs-json"]) {
      expect((await fetch(url + path)).status).toBe(404);
    }
  });
});

describe("shutdown", () => {
  it("finishes the current request, then closes everything", async () => {
    const { port } = await use(createSilentServer());
    const { app, url } = await startCore({ CORE_DATABASE_URL: withPort(databaseUrl, port) });
    const redis = app.get(RedisConnection).client;

    // The silent database keeps this request open for about 1.5 seconds.
    const current = getStatus(url);
    await vi.waitFor(() => {
      expect(redis.status).toBe("ready");
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const closed = app.close();

    expect(summarize(await current)).toMatchObject({ database: "unavailable", redis: "working" });
    await closed;
    await vi.waitFor(() => {
      expect(redis.status).toBe("end");
    });
    await expect(fetch(`${url}/health/live`)).rejects.toThrow();
  });

  it("does not wait forever for a client that never finishes its request", async () => {
    const { app, url } = await startCore();
    const client = connect(Number(new URL(url).port), "127.0.0.1");
    cleanups.push(() => Promise.resolve(client.destroy()));
    client.on("error", () => undefined);
    client.write("GET /health/live HTTP/1.1\r\nHost: core\r\n");
    await new Promise((resolve) => setTimeout(resolve, 200));

    const startedAt = performance.now();
    await app.close();
    expect(performance.now() - startedAt).toBeLessThan(7_000);
  }, 10_000);
});
