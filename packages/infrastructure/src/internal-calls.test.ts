import { createHmac } from "node:crypto";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Controller, Get, Module, UseGuards } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  INTERNAL_TOKEN_HEADER,
  PROBLEM_CONTENT_TYPE,
  problemSchema,
  REQUEST_ID_HEADER,
} from "@vie/contracts";
import { ProblemFilter } from "@vie/service-kit";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  type Caller,
  createInternalGuard,
  InternalCaller,
  InternalCallError,
  InternalClient,
  signInternalToken,
  verifyInternalToken,
} from "./internal-calls.js";

const secret = "test-secret";
const organizationId = "0199a000-0000-7000-8000-000000000001";
const createToken = () => signInternalToken(secret, { from: "core", to: "image", organizationId });

/** A token with a correct signature and any content. */
function signContent(content: string): string {
  const body = Buffer.from(content).toString("base64url");
  const signature = createHmac("sha256", secret).update(`internal-token.${body}`);
  return `${body}.${signature.digest("base64url")}`;
}

describe("verifyInternalToken", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts a token for this service until it is 60 seconds old", () => {
    vi.useFakeTimers();
    const token = createToken();
    vi.advanceTimersByTime(59_000);
    expect(verifyInternalToken(secret, token, "image")).toEqual({ from: "core", organizationId });
    vi.advanceTimersByTime(2_000);
    expect(verifyInternalToken(secret, token, "image")).toBeNull();
  });

  it("refuses a token for another service or with another secret", () => {
    expect(verifyInternalToken(secret, createToken(), "ai")).toBeNull();
    expect(verifyInternalToken("other-secret", createToken(), "image")).toBeNull();
  });

  it.each([
    ["an empty text", ""],
    ["no token at all", "Bearer abc"],
    ["only dots", ".."],
    ["a changed organization", createToken().replace(/^.{40}/, "A".repeat(40))],
    ["a shorter signature", createToken().slice(0, -4)],
    ["something added at the end", `${createToken()}.extra`],
    ["a signed text that is not JSON", signContent("not JSON")],
    ["signed JSON that is not a token", signContent(`{"to":"image"}`)],
  ])("refuses %s", (_case, token) => {
    expect(verifyInternalToken(secret, token, "image")).toBeNull();
  });
});

describe("createInternalGuard", () => {
  @Controller("internal/v1/caller")
  @UseGuards(createInternalGuard("image", secret))
  class CallerController {
    @Get()
    getCaller(@InternalCaller() caller: Caller): object {
      return caller;
    }
  }
  @Module({ controllers: [CallerController] })
  class TestModule {}

  let app: NestExpressApplication;
  let url: string;

  beforeAll(async () => {
    app = await NestFactory.create<NestExpressApplication>(
      TestModule,
      // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest types its options as a class, but expects a plain object.
      { logger: false },
    );
    app.useGlobalFilters(new ProblemFilter());
    await app.listen(0, "127.0.0.1");
    url = await app.getUrl();
  });
  afterAll(() => app.close());

  it("gives the caller to the controller", async () => {
    const client = new InternalClient({ from: "core", to: "image", baseUrl: url, secret });
    const schema = z.object({ from: z.string(), organizationId: z.string() });
    await expect(
      client.request(schema, "/caller", { organizationId, requestId: "test" }),
    ).resolves.toEqual({ from: "core", organizationId });
  });

  it.each([
    ["without a token", {}],
    ["with a wrong token", { [INTERNAL_TOKEN_HEADER]: "wrong" }],
  ])("answers 401 %s", async (_case, headers) => {
    const response = await fetch(`${url}/internal/v1/caller`, { headers });
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toBe(PROBLEM_CONTENT_TYPE);
    expect(problemSchema.parse(await response.json()).code).toBe("unauthorized");
  });
});

describe("InternalClient", () => {
  const servers: Server[] = [];
  afterEach(() => {
    for (const server of servers.splice(0)) {
      server.closeAllConnections();
      server.close();
    }
  });

  async function connectTo(answer: RequestListener): Promise<InternalClient> {
    const server = createServer(answer);
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;
    return new InternalClient({ from: "core", to: "image", baseUrl, secret, timeoutMs: 300 });
  }
  const answerWith =
    (status: number, body?: string): RequestListener =>
    (_request, response) => {
      response.writeHead(status).end(body);
    };
  const schema = z.object({ id: z.string() });
  const call = (client: InternalClient) =>
    client.request(schema, "/images", { organizationId, requestId: "request-1" });
  const problem = {
    type: "about:blank",
    title: "Not found",
    status: 404,
    code: "not_found",
    detail: "There is no such image.",
    request_id: "request-1",
  };

  it("sends the request ID, the token and the body", async () => {
    let received: object = {};
    const client = await connectTo((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const { method, url, headers } = request;
        const token = headers[INTERNAL_TOKEN_HEADER] as string;
        received = {
          method,
          url,
          requestId: headers[REQUEST_ID_HEADER],
          caller: verifyInternalToken(secret, token, "image"),
          body: JSON.parse(Buffer.concat(chunks).toString()) as unknown,
        };
        response.end(`{"id":"new"}`);
      });
    });
    const options = { method: "POST", organizationId, requestId: "request-1", body: { a: 1 } };
    await expect(
      client.request(schema, "/images?limit=1", { ...options, method: "POST" }),
    ).resolves.toEqual({ id: "new" });
    expect(received).toEqual({
      method: "POST",
      url: "/internal/v1/images?limit=1",
      requestId: "request-1",
      caller: { from: "core", organizationId },
      body: { a: 1 },
    });
  });

  it("accepts an answer without a body", async () => {
    const client = await connectTo(answerWith(204));
    await expect(
      client.request(z.undefined(), "/images", { organizationId, requestId: "request-1" }),
    ).resolves.toBeUndefined();
  });

  it.each([
    ["an error with a problem", answerWith(404, JSON.stringify(problem)), 404, problem],
    ["an error that is not JSON", answerWith(502, "<html>"), 502, null],
    ["an answer that is not JSON", answerWith(200, "<html>"), 200, null],
    ["an answer in a wrong format", answerWith(200, `{"id":1}`), 200, null],
    ["no answer in time", () => undefined, null, null],
    ["a broken connection", (request) => request.socket.destroy(), null, null],
  ])("reports %s", async (_case, answer, status, expectedProblem) => {
    const error: unknown = await call(await connectTo(answer)).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(InternalCallError);
    expect(error).toMatchObject({ service: "image", status, problem: expectedProblem });
  });

  it("reports a service that is down", async () => {
    const client = await connectTo(answerWith(200));
    await new Promise((resolve) => servers.pop()?.close(resolve));
    await expect(call(client)).rejects.toMatchObject({ status: null, problem: null });
    await expect(call(client)).rejects.toThrow("image did not answer");
  });
});
