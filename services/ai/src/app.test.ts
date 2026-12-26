import { type DeploymentsResponse, deploymentsResponseSchema, problemSchema } from "@vie/contracts";
import { InternalClient, signInternalToken } from "@vie/infrastructure";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import type { AiOptions } from "./infrastructure/index.js";
import { aiSettingsSchema } from "./settings.js";
import { createOptions, startFakeServer } from "./test-support.js";

const organizationId = "0199a000-0000-7000-8000-000000000001";
const secret = createOptions().INTERNAL_AUTH_SECRET;

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function start(options?: Partial<AiOptions>): Promise<string> {
  const app: NestExpressApplication = await createApp(createOptions(options));
  cleanups.push(() => app.close());
  await app.listen(0, "127.0.0.1");
  return app.getUrl();
}

const getDeployments = (url: string): Promise<DeploymentsResponse> =>
  new InternalClient({ from: "core", to: "ai", baseUrl: url, secret }).request(
    deploymentsResponseSchema,
    "/deployments",
    { organizationId, requestId: "test-1" },
  );

describe("the deployments", () => {
  it("are listed with the local AI first, and whether each one can be used", async () => {
    const model = await startFakeServer(() => ({}));
    cleanups.push(() => model.close());
    const url = await start({ LOCAL_AI_URL: model.url });
    expect(await getDeployments(url)).toEqual({
      deployments: [
        {
          name: "local",
          ai: "local",
          model: "LFM3-VL 2B",
          tasks: ["detect"],
          available: true,
          unavailable_reason: null,
        },
        {
          name: "gemini",
          ai: "online",
          model: "Gemini 3.5 Flash-Lite",
          tasks: ["detect"],
          available: true,
          unavailable_reason: null,
        },
      ],
    });
  });

  it("are listed without a database, a local model or a key", async () => {
    const url = await start({
      AI_DATABASE_URL: "postgresql://user:password@127.0.0.1:1/none",
      GEMINI_API_KEY: undefined,
    });
    const { deployments } = await getDeployments(url);
    expect(deployments).toMatchObject([
      { name: "local", available: false, unavailable_reason: "not_running" },
      { name: "gemini", available: false, unavailable_reason: "no_key" },
    ]);
    expect((await fetch(`${url}/health/live`)).status).toBe(200);
    expect((await fetch(`${url}/health/ready`)).status).toBe(503);
  });

  it("are only for other VIE services", async () => {
    const url = await start();
    const toImage = signInternalToken(secret, { from: "core", to: "image", organizationId });
    for (const headers of [{}, { "x-internal-token": "wrong" }, { "x-internal-token": toImage }]) {
      const response = await fetch(`${url}/internal/v1/deployments`, { headers });
      expect(response.status).toBe(401);
      expect(problemSchema.parse(await response.json()).code).toBe("unauthorized");
    }
    expect((await fetch(`${url}/health/ready`)).status).toBe(200);
  });
});

describe("settings", () => {
  const { AI_DATABASE_URL, REDIS_URL, IMAGE_URL, LOCAL_AI_URL, INTERNAL_AUTH_SECRET } =
    createOptions();
  const required = { AI_DATABASE_URL, REDIS_URL, IMAGE_URL, LOCAL_AI_URL, INTERNAL_AUTH_SECRET };

  it("need no key for the online AI", () => {
    expect(aiSettingsSchema.parse(required)).toMatchObject({
      GEMINI_MODEL: "gemini-3.5-flash-lite",
      LOCAL_AI_MODEL: "LFM3-VL-2B",
    });
  });
});
