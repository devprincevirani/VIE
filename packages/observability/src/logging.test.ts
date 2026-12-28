import { Controller, Get, type INestApplication, Logger, Module, Post } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createLoggingModule, RequestId, setUpLogging } from "./index.js";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

type Line = Record<string, unknown>;
const lines: Line[] = [];
let rawOutput = "";

@Controller()
class TestController {
  readonly #logger = new Logger("Test");

  @Get("things")
  list(@RequestId() requestId: string): { requestId: string } {
    this.#logger.log("Listing things");
    return { requestId };
  }

  @Post("things")
  create(): void {
    this.#logger.log("Creating a thing");
  }

  @Get("secrets")
  secrets(): void {
    this.#logger.log(
      {
        password: "leak-1",
        request: { headers: { Authorization: "leak-2", cookie: "leak-3", "x-api-key": "leak-4" } },
        response: { headers: { "set-cookie": ["leak-5"] } },
        deep: [{ deeper: { access_token: "leak-6", clientSecret: { value: "leak-7" } } }],
        rawHeaders: ["Cookie", "leak-11"],
        pwd: "leak-12",
        accessTokens: ["leak-13"],
        databaseUrl: "postgresql://app:leak-14@db.example/vie",
        usage: { input_tokens: 12 },
      },
      "Calling a provider",
    );
    this.#logger.error(Object.assign(new Error("Provider failed"), { apiKey: "leak-8" }));
    this.#logger.error(
      new Error("Cannot reach redis://:x@leak-15/@cache.example:6379 with bearer leak-16.x"),
    );
  }

  @Get("health/live")
  live(): void {
    // Nothing to do.
  }
}

@Module({
  imports: [
    createLoggingModule({
      service: "test-service",
      level: "info",
      destination: {
        write(line) {
          rawOutput += line;
          lines.push(JSON.parse(line) as Line);
        },
      },
    }),
  ],
  controllers: [TestController],
})
class TestModule {}

let app: INestApplication;
let url: string;

beforeAll(async () => {
  Logger.overrideLogger(false);
  app = await NestFactory.create(TestModule);
  await setUpLogging(app);
  await app.listen(0, "127.0.0.1");
  url = await app.getUrl();
});

afterAll(() => app.close());

beforeEach(() => {
  lines.length = 0;
  rawOutput = "";
});

/** The summary is written just after the client has its answer. */
async function answeredLine(): Promise<Line> {
  return vi.waitFor(() => {
    const line = lines.find((entry) => "status_code" in entry);
    if (!line) throw new Error("The request has no summary line");
    return line;
  });
}

describe("request ID", () => {
  it.each(["web-1.A_b", "a".repeat(128)])("keeps a safe ID: %s", async (id) => {
    const response = await fetch(`${url}/things`, { headers: { "x-request-id": id } });
    expect(response.headers.get("x-request-id")).toBe(id);
    expect(await response.json()).toEqual({ requestId: id });
  });

  it.each(["", "a".repeat(129), "two words", "a;b", '{"a":1}'])(
    "replaces an unsafe ID: %s",
    async (id) => {
      const response = await fetch(`${url}/things`, { headers: { "x-request-id": id } });
      expect(response.headers.get("x-request-id")).toMatch(UUID);
    },
  );

  it("creates a different ID for each request", async () => {
    const [first, second] = await Promise.all([fetch(`${url}/things`), fetch(`${url}/things`)]);
    expect(first.headers.get("x-request-id")).toMatch(UUID);
    expect(first.headers.get("x-request-id")).not.toBe(second.headers.get("x-request-id"));
  });
});

describe("log lines", () => {
  it("have the service name and the request ID", async () => {
    await fetch(`${url}/things`, { headers: { "x-request-id": "req-1" } });
    expect(await answeredLine()).toMatchObject({
      level: "info",
      method: "GET",
      path: "/things",
      status_code: 200,
    });
    expect(lines.map((line) => line.msg)).toContain("Listing things");
    for (const line of lines) {
      expect(line).toMatchObject({ service: "test-service", request_id: "req-1" });
    }
  });

  it("leave out the query string", async () => {
    await fetch(`${url}/things?email=someone@example.com`);
    await answeredLine();
    expect(rawOutput).not.toContain("example.com");
  });

  it("leave out health checks", async () => {
    await fetch(`${url}/health/live`);
    await fetch(`${url}/things`);
    await answeredLine();
    expect(rawOutput).not.toContain("/health/live");
  });

  it.each([
    ["a body that is not JSON", "/things", "{broken", 400],
    ["an unknown address", "/nothing", "{}", 404],
  ])("cover %s", async (_name, path, body, status) => {
    const response = await fetch(url + path, {
      method: "POST",
      headers: { "content-type": "application/json", "x-request-id": "req-2" },
      body,
    });
    expect(response.headers.get("x-request-id")).toBe("req-2");
    expect(await answeredLine()).toMatchObject({ request_id: "req-2", path, status_code: status });
  });

  it("never contain secrets, at any depth or in an error", async () => {
    await fetch(`${url}/secrets`, {
      headers: { authorization: "Bearer leak-9", cookie: "session=leak-10" },
    });
    await answeredLine();
    expect(rawOutput).not.toContain("leak-");
    expect(rawOutput).toContain("[redacted]");
    expect(rawOutput).toContain("Provider failed");
    expect(rawOutput).toContain("postgresql://[redacted]@db.example/vie");
    expect(lines).toContainEqual(expect.objectContaining({ usage: { input_tokens: 12 } }));
  });
});
