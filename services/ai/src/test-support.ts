import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import type { DetectDefinition } from "@vie/contracts";
import { loadSettings } from "@vie/service-kit";
import { z } from "zod";
import type { AiOptions } from "./infrastructure/index.js";

/** From .env.local. Tests never use the development database. */
export const testSettings = loadSettings(
  z.object({
    AI_TEST_DATABASE_URL: z.url(),
    AI_TEST_MIGRATION_DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
  }),
  process.env,
);

/** Every line logged in this test file. The logger is shared by all apps in one process. */
export const logLines: string[] = [];

/** Nothing listens on port 1. */
const CLOSED_URL = "http://127.0.0.1:1";

/** No test reaches a real AI, because every address here is closed until a test gives its own. */
export const createOptions = (options: Partial<AiOptions> = {}): AiOptions => ({
  LOG_LEVEL: "info",
  AI_DATABASE_URL: testSettings.AI_TEST_DATABASE_URL,
  AI_DATABASE_POOL_SIZE: 10,
  REDIS_URL: testSettings.REDIS_URL,
  IMAGE_URL: CLOSED_URL,
  LOCAL_AI_URL: CLOSED_URL,
  LOCAL_AI_MODEL: "LFM3-VL-2B",
  OLLAMA_URL: CLOSED_URL,
  AI_KEYS_SECRET: "a-secret-that-only-locks-the-keys-in-tests",
  platformUrls: { groq: CLOSED_URL, gemini: CLOSED_URL, openai: CLOSED_URL },
  INTERNAL_AUTH_SECRET: "a-secret-that-only-the-tests-use-here",
  logDestination: {
    write(line) {
      logLines.push(line);
    },
  },
  ...options,
});

export const kitchenTask: DetectDefinition = {
  type: "detect",
  labels: [
    { name: "window", description: "A window with its frame." },
    { name: "kitchen_cabinet", description: "A kitchen cupboard." },
    { name: "sink", description: "A basin for washing." },
  ],
  attributes: [{ name: "condition", allowed_values: ["good", "worn", "damaged"] }],
};

export interface FakeRequest {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: string;
}
/** "hang" never answers. "stop halfway" sends only the start of its answer. */
export type FakeReply =
  { status?: number; headers?: Record<string, string>; body?: unknown } | "hang" | "stop halfway";

export interface FakeServer {
  url: string;
  requests: FakeRequest[];
  /** Tests change this. */
  reply: (request: FakeRequest) => FakeReply;
  close(): Promise<void>;
}

/** Stands in for a model provider or another service. */
export async function startFakeServer(reply: FakeServer["reply"]): Promise<FakeServer> {
  const server = createServer((request, response) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      const { method = "", url: path = "", headers } = request;
      const received = { method, path, headers, body: Buffer.concat(chunks).toString() };
      fake.requests.push(received);
      const answer = fake.reply(received);
      if (answer === "hang") return;
      if (answer === "stop halfway") {
        response.writeHead(200, { "content-type": "application/json" });
        response.write('{"choices": [');
        return;
      }
      const { status = 200, body = {} } = answer;
      response.writeHead(status, { "content-type": "application/json", ...answer.headers });
      response.end(body instanceof Uint8Array ? body : JSON.stringify(body));
    })();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const fake: FakeServer = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests: [],
    reply,
    close: async () => {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    },
  };
  return fake;
}
