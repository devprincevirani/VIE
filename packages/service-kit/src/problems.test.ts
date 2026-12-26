import type { IncomingMessage, ServerResponse } from "node:http";
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  type INestApplication,
  InternalServerErrorException,
  Logger,
  MethodNotAllowedException,
  Module,
  NotFoundException,
  Param,
  Post,
  Res,
  ServiceUnavailableException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { type Problem, problemSchema } from "@vie/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createValidationPipe, ProblemException, ProblemFilter } from "./index.js";

const thingSchema = z.object({
  name: z.string(),
  tags: z.array(z.object({ label: z.string() })).default([]),
});

const failures: Record<string, unknown> = {
  problem: new ProblemException("not_found", "This analysis does not exist."),
  notFound: new NotFoundException("internal-detail"),
  method: new MethodNotAllowedException("internal-detail"),
  unavailable: new ServiceUnavailableException("internal-detail"),
  forbidden: new ForbiddenException("internal-detail"),
  internal: new InternalServerErrorException("internal-detail"),
  redirect: new HttpException("internal-detail", 302),
  error: new Error("internal-detail"),
  text: "internal-detail",
};

@Controller()
class TestController {
  @Post("things")
  create(@Body({ schema: thingSchema }) thing: z.output<typeof thingSchema>): unknown {
    return thing;
  }

  @Get("fail/:name")
  fail(@Param("name") name: string): never {
    throw failures[name];
  }

  @Get("half")
  half(@Res() response: ServerResponse): never {
    response.write("half an answer");
    throw new Error("internal-detail");
  }
}

@Module({ controllers: [TestController] })
class TestModule {}

const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
let app: INestApplication;
let url: string;

beforeAll(async () => {
  Logger.overrideLogger(logger);
  app = await NestFactory.create(TestModule);
  app.use((_request: IncomingMessage, response: ServerResponse, next: () => void) => {
    response.setHeader("x-request-id", "req-1");
    next();
  });
  app.useGlobalFilters(new ProblemFilter());
  app.useGlobalPipes(createValidationPipe());
  await app.listen(0, "127.0.0.1");
  url = await app.getUrl();
});

afterAll(() => app.close());

beforeEach(() => {
  logger.error.mockClear();
});

async function readProblem(response: Response): Promise<Problem> {
  expect(response.headers.get("content-type")).toContain("application/problem+json");
  const problem = problemSchema.parse(await response.json());
  expect(problem.status).toBe(response.status);
  expect(problem.request_id).toBe("req-1");
  return problem;
}

function post(body: string, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${url}/things`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

describe("errors thrown by the service", () => {
  it.each([
    ["notFound", 404, "not_found"],
    ["method", 405, "method_not_allowed"],
    ["unavailable", 503, "service_unavailable"],
    ["forbidden", 403, "invalid_request"],
    ["internal", 500, "internal_error"],
    ["redirect", 500, "internal_error"],
    ["error", 500, "internal_error"],
    ["text", 500, "internal_error"],
  ])("answers %s with %i %s and none of its text", async (name, status, code) => {
    const problem = await readProblem(await fetch(`${url}/fail/${name}`));
    expect(problem).toMatchObject({ status, code });
    expect(JSON.stringify(problem)).not.toContain("internal-detail");
  });

  it("shows the text of a ProblemException", async () => {
    const problem = await readProblem(await fetch(`${url}/fail/problem`));
    expect(problem).toMatchObject({ code: "not_found", detail: "This analysis does not exist." });
  });

  it("logs unknown errors with their stack, and not the caller's mistakes", async () => {
    await fetch(`${url}/fail/notFound`);
    expect(logger.error).not.toHaveBeenCalled();
    await fetch(`${url}/fail/error`);
    expect(logger.error).toHaveBeenCalledOnce();
    expect(logger.error.mock.lastCall?.[0]).toBe(failures.error);
  });

  it("closes the connection when part of the answer has already left", async () => {
    const response = await fetch(`${url}/half`);
    await expect(response.text()).rejects.toThrow();
    expect(logger.error).toHaveBeenCalledOnce();
  });
});

describe("errors in the request", () => {
  it.each(["GET", "POST", "DELETE"])(
    "answers %s for an unknown address with 404",
    async (method) => {
      const problem = await readProblem(await fetch(`${url}/nothing?key=value`, { method }));
      expect(problem.code).toBe("not_found");
      expect(JSON.stringify(problem)).not.toContain("nothing?key");
    },
  );

  it("answers HEAD for an unknown address with 404 and no body", async () => {
    const response = await fetch(`${url}/nothing`, { method: "HEAD" });
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(await response.text()).toBe("");
  });

  it("explains a body that is not JSON", async () => {
    const problem = await readProblem(await post("{broken"));
    expect(problem).toMatchObject({
      status: 400,
      code: "invalid_request",
      detail: "The body is not valid JSON.",
    });
  });

  it("answers 413 for a body that is too large", async () => {
    const problem = await readProblem(await post(JSON.stringify({ name: "a".repeat(200_000) })));
    expect(problem).toMatchObject({ status: 413, code: "payload_too_large" });
  });

  it("answers 415 for an encoding it cannot read", async () => {
    const problem = await readProblem(await post("{}", { "content-encoding": "unknown" }));
    expect(problem).toMatchObject({ status: 415, code: "unsupported_media_type" });
  });
});

describe("validation", () => {
  it("gives the controller the checked value", async () => {
    const response = await post(JSON.stringify({ name: "Door", extra: true }));
    expect(await response.json()).toEqual({ name: "Door", tags: [] });
  });

  it("lists the path of every invalid field", async () => {
    const problem = await readProblem(await post(JSON.stringify({ tags: [{ label: 1 }] })));
    expect(problem).toMatchObject({ status: 400, code: "invalid_request" });
    expect(problem.errors?.map((error) => error.path)).toEqual(["name", "tags.0.label"]);
  });

  it("answers a missing body in the same way", async () => {
    const problem = await readProblem(await fetch(`${url}/things`, { method: "POST" }));
    expect(problem.code).toBe("invalid_request");
    expect(problem.errors).toHaveLength(1);
  });
});
