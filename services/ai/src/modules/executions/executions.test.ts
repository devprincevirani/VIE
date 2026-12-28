import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { INestApplicationContext } from "@nestjs/common";
import {
  type ExtractDefinition,
  INTERNAL_TOKEN_HEADER,
  type Message,
  type MessageOf,
  messageSchema,
  type TaskDefinition,
} from "@vie/contracts";
import { RetryLater, saveMessage, verifyInternalToken } from "@vie/infrastructure";
import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorker } from "../../app.js";
import { type AiOptions, Database } from "../../infrastructure/index.js";
import { ChangeDeployments, Deployments } from "../deployments/index.js";
import { StepQueues } from "./step-queues.js";
import { RunStep } from "./use-cases/run-step.js";
import {
  createOptions,
  type FakeReply,
  type FakeServer,
  kitchenTask,
  logLines,
  startFakeServer,
  testSettings,
} from "../../test-support.js";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../../..", import.meta.url));
const ownerUrl = testSettings.AI_TEST_MIGRATION_DATABASE_URL;
const organizationId = "0199a000-0000-7000-8000-000000000001";
const prefix = `ai-test-${randomUUID().slice(0, 8)}`;
const secret = createOptions().INTERNAL_AUTH_SECRET;

const prisma = (...args: string[]): Promise<{ stdout: string }> =>
  run("node_modules/.bin/prisma", args, {
    cwd: root,
    env: { ...process.env, AI_MIGRATION_DATABASE_URL: ownerUrl },
  });

const app = new Database(testSettings.AI_TEST_DATABASE_URL);
// Owns the tables, so Row-Level Security does not apply to it.
const owner = new Database(ownerUrl);

let local: FakeServer;
let gemini: FakeServer;
let images: FakeServer;
let worker: INestApplicationContext;
/** The IDs of the saved AIs. */
const saved = { local: "", careful: "", gemini: "" };

const photo = Buffer.from("the bytes of a photo");
const link = "/files/models/photo.jpg?signature=signed-link";

function answerAsImageService({ path, headers, body }: FakeServer["requests"][number]): FakeReply {
  if (path === link) return { headers: { "content-type": "image/jpeg" }, body: photo };
  const token = String(headers[INTERNAL_TOKEN_HEADER]);
  const caller = verifyInternalToken(secret, token, "image");
  if (path !== "/internal/v1/images/links" || caller?.organizationId !== organizationId) {
    return { status: 404 };
  }
  const { image_ids } = JSON.parse(body) as { image_ids: string[] };
  const copy = { url: link, content_type: "image/jpeg", width: 1024, height: 683 };
  return { body: { links: image_ids.map((image_id) => ({ image_id, ...copy })) } };
}

const localAnswer = (content: string): FakeReply => ({
  body: {
    model: "LFM3-VL-2B-Q4",
    choices: [{ finish_reason: "stop", message: { content } }],
    usage: { prompt_tokens: 900, completion_tokens: 50 },
  },
});
const sink = localAnswer(
  '[{"label": "sink", "bbox_2d": [100, 200, 300, 400], "condition": "worn"}]',
);
/** A task that a person made, with their own answer. */
const doorsTask: ExtractDefinition = {
  type: "extract",
  instructions: "Count the doors.",
  answer: {
    kind: "group",
    hint: "",
    fields: [
      { name: "doorCount", shape: { kind: "number", hint: "" } },
      { name: "Remarks", shape: { kind: "text", hint: "" } },
      {
        name: "places",
        shape: { kind: "list", hint: "", item: { kind: "box", hint: "" } },
      },
    ],
  },
};
const nothingFound: FakeReply = {
  body: {
    candidates: [{ content: { parts: [{ text: "[]" }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 1_290, candidatesTokenCount: 5 },
  },
};

const geminiModels: FakeReply = {
  body: {
    models: [
      { name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: ["generateContent"] },
    ],
  },
};

/** What a person does on the page "AI models". */
const changes = (): ChangeDeployments =>
  new ChangeDeployments(worker.get(Deployments, { strict: false }), worker.get(Database));
async function addGemini(): Promise<string> {
  const { id } = await changes().add({
    platform: "gemini",
    key: "test-gemini-key",
    model: "gemini-3.5-flash-lite",
  });
  return id;
}

/** Gives each answer once, then repeats the last one. */
function inOrder(...replies: FakeReply[]): FakeServer["reply"] {
  let next = 0;
  return () => replies[Math.min(next++, replies.length - 1)] ?? {};
}

const startWorker = (options: Partial<AiOptions> = {}): Promise<INestApplicationContext> =>
  createWorker(
    createOptions({
      prefix,
      LOCAL_AI_URL: local.url,
      platformUrls: { gemini: gemini.url },
      IMAGE_URL: images.url,
      ...options,
    }),
  );

beforeAll(async () => {
  [local, gemini, images] = await Promise.all([
    startFakeServer(() => sink),
    startFakeServer(() => nothingFound),
    startFakeServer(answerAsImageService),
  ]);
  worker = await startWorker();
  gemini.reply = () => geminiModels;
  const [fast, careful] = await worker.get(Deployments, { strict: false }).list();
  saved.local = fast?.id ?? "";
  saved.careful = careful?.id ?? "";
  saved.gemini = await addGemini();
}, 30_000);

afterAll(async () => {
  await worker.close();
  await Promise.all([local, gemini, images].map((server) => server.close()));
  await Promise.all([app.onApplicationShutdown(), owner.onApplicationShutdown()]);
  const redis = new Redis(testSettings.REDIS_URL);
  for await (const keys of redis.scanStream({ match: `${prefix}:*`, count: 1_000 })) {
    if ((keys as string[]).length > 0) await redis.del(keys as string[]);
  }
  redis.disconnect();
}, 15_000);

beforeEach(() => {
  local.reply = () => sink;
  gemini.reply = () => nothingFound;
  images.reply = answerAsImageService;
  for (const server of [local, gemini, images]) server.requests.length = 0;
});

interface Step {
  stepId: string;
  send: () => Promise<void>;
}

interface Limits {
  timeLimitSeconds?: number;
  msLeft?: number;
  task?: TaskDefinition;
}

const createPayload = (
  stepId: string,
  deployment: string,
  { timeLimitSeconds = 60, msLeft = 3_600_000, task = kitchenTask }: Limits = {},
): MessageOf<"ai.run-step.v1">["payload"] => ({
  step_id: stepId,
  analysis_id: randomUUID(),
  deployment,
  task: { ...task, image_id: randomUUID() },
  time_limit_seconds: timeLimitSeconds,
  deadline_at: new Date(Date.now() + msLeft).toISOString(),
});

/** Sends a step to the worker the way Core does, through the messages queue. */
async function sendStep(deployment = saved.local, limits?: Limits): Promise<Step> {
  const stepId = randomUUID();
  const payload = createPayload(stepId, deployment, limits);
  const send = () =>
    app.client.$transaction((tx) =>
      saveMessage(tx, { name: "ai.run-step.v1", organizationId, requestId: "test-1", payload }),
    );
  await send();
  return { stepId, send };
}

/** Everything the worker told Core about a step. */
async function readReports({ stepId }: Pick<Step, "stepId">): Promise<Message[]> {
  const rows = await app.client.outboxMessage.findMany({
    where: {
      name: { startsWith: "core." },
      message: { path: ["payload", "step_id"], equals: stepId },
    },
  });
  return rows.map(({ message }) => messageSchema.parse(message));
}

const waitForReport = (step: Step, timeout = 10_000): Promise<Message> =>
  vi.waitFor(
    async () => {
      const [report] = await readReports(step);
      if (!report) throw new Error("No report yet");
      return report;
    },
    { timeout, interval: 50 },
  );

const readExecutions = ({ stepId }: Step) =>
  owner.client.modelExecution.findMany({ where: { stepId }, orderBy: { createdAt: "asc" } });

const failedWith = (error_type: string) => ({
  name: "core.step-failed.v1",
  organization_id: organizationId,
  request_id: "test-1",
  payload: { error_type },
});

describe("migrations", () => {
  it("give the same tables as schema.prisma, starting from an empty database", async () => {
    const { stdout } = await prisma(
      "migrate",
      "diff",
      "--from-migrations=prisma/migrations",
      "--to-schema=prisma/schema.prisma",
      "--exit-code",
    );
    expect(stdout).toContain("No difference detected");
  }, 30_000);
});

describe("a step", () => {
  it("runs on the photo from the Image service, and its result goes to Core", async () => {
    const step = await sendStep();
    const report = await waitForReport(step);
    const [execution, ...others] = await readExecutions(step);
    const output = {
      type: "detect",
      objects: [
        {
          label: "sink",
          box: { x: 0.1, y: 0.2, width: 0.2, height: 0.2 },
          attributes: { condition: "worn" },
          confidence: null,
        },
      ],
    };
    expect(others).toEqual([]);
    expect(execution).toMatchObject({
      organizationId,
      status: "completed",
      output,
      rawOutput: { choices: [{ finish_reason: "stop" }] },
      inputTokens: 900,
      outputTokens: 50,
      costMicros: 0,
    });
    expect(execution?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(report).toMatchObject({
      name: "core.step-completed.v1",
      organization_id: organizationId,
      request_id: "test-1",
      payload: {
        execution_id: execution?.id,
        model: "LFM3-VL 2B Q4",
        revision: "LFM3-VL-2B-Q4",
        output,
        latency_ms: execution?.latencyMs,
        cost_micros: 0,
      },
    });
    expect(local.requests[0]?.body).toContain(photo.toString("base64"));
  });

  it("with a person's own answer gives exactly that answer to Core", async () => {
    local.reply = () =>
      localAnswer('{"door_count": "2", "places": [[100, 200, 300, 400]], "color": "red"}');
    const step = await sendStep(saved.local, { task: doorsTask });
    const report = await waitForReport(step);
    const output = {
      type: "extract",
      data: { doorCount: 2, Remarks: null, places: [{ x: 0.1, y: 0.2, width: 0.2, height: 0.2 }] },
    };
    expect(report).toMatchObject({ name: "core.step-completed.v1", request_id: "test-1" });
    expect(report.payload).toHaveProperty("output", output);
    const [execution, ...others] = await readExecutions(step);
    expect(others).toEqual([]);
    expect(execution).toMatchObject({ status: "completed", output });
    expect(local.requests[0]?.body).toContain(doorsTask.instructions);
  });

  it("saves what the online AI costs, and the terms of its deployment", async () => {
    const step = await sendStep(saved.gemini);
    const report = await waitForReport(step);
    // 1290 * 0.3 + 5 * 2.5 = 399.5
    expect(report.payload).toMatchObject({ cost_micros: 400, model: "Gemini 3.5 Flash-Lite" });
    const deployment = await owner.client.modelDeployment.findUniqueOrThrow({
      where: { id: saved.gemini },
      include: { model: true },
    });
    expect(deployment).toMatchObject({
      customerPhotosAllowed: false,
      model: { provider: "Google Gemini", commercialUseApproved: false },
    });
  });

  it("that arrives again never calls the model or reports a second time", async () => {
    const step = await sendStep();
    await waitForReport(step);
    await step.send();
    // The same queue runs one step at a time, so when this one is ready, the repeated one is too.
    await waitForReport(await sendStep());
    expect(local.requests).toHaveLength(2);
    expect(await readReports(step)).toHaveLength(1);
  });

  it.each(["unknown", randomUUID()])("for the AI %s, which nobody saved, fails", async (id) => {
    expect(await waitForReport(await sendStep(id))).toMatchObject({
      name: "core.step-failed.v1",
      payload: { error_type: "ai_deleted", execution_id: null, model: null },
    });
  });

  it("is visible only to its own organization", async () => {
    const step = await sendStep();
    await waitForReport(step);
    const count = (id: string) =>
      app.asOrganization(id, (tx) => tx.modelExecution.count({ where: { stepId: step.stepId } }));
    expect(await count(organizationId)).toBe(1);
    expect(await count(randomUUID())).toBe(0);
    expect(await app.client.modelExecution.count()).toBe(0);
  });
});

describe("a failed call", () => {
  it("is repeated when the provider had a problem, and only the end is reported", async () => {
    local.reply = inOrder({ status: 500 }, sink);
    const step = await sendStep();
    expect((await waitForReport(step)).name).toBe("core.step-completed.v1");
    expect(await readExecutions(step)).toMatchObject([
      { status: "failed", errorType: "provider_unavailable" },
      { status: "completed", errorType: null },
    ]);
    expect(await readReports(step)).toHaveLength(1);
  });

  it("is repeated once when the answer is not usable", async () => {
    local.reply = () => localAnswer("I see a kitchen.");
    const step = await sendStep();
    const report = await waitForReport(step);
    const executions = await readExecutions(step);
    expect(executions).toMatchObject([
      { errorType: "invalid_output", outputTokens: 50 },
      { errorType: "invalid_output", outputTokens: 50 },
    ]);
    expect(report).toMatchObject(failedWith("invalid_output"));
    expect(report.payload).toMatchObject({ execution_id: executions[1]?.id });
  });

  it("is repeated once when the answer has nothing that the person asked for", async () => {
    const useless = localAnswer('{"color": "red"}');
    local.reply = inOrder(useless, localAnswer('{"doorCount": 1}'));
    const repaired = await sendStep(saved.local, { task: doorsTask });
    expect(await waitForReport(repaired)).toMatchObject({
      name: "core.step-completed.v1",
      payload: { output: { type: "extract", data: { doorCount: 1, Remarks: null, places: [] } } },
    });
    expect(await readExecutions(repaired)).toMatchObject([
      { status: "failed", errorType: "invalid_output" },
      { status: "completed", errorType: null },
    ]);

    local.reply = () => useless;
    const step = await sendStep(saved.local, { task: doorsTask });
    expect(await waitForReport(step)).toMatchObject(failedWith("invalid_output"));
    expect(await readExecutions(step)).toHaveLength(2);
  });

  it("waits as long as the provider asks", async () => {
    local.reply = inOrder({ status: 429, headers: { "retry-after": "2" } }, sink);
    const startedAt = performance.now();
    const step = await sendStep();
    expect((await waitForReport(step)).name).toBe("core.step-completed.v1");
    expect(performance.now() - startedAt).toBeGreaterThan(2_000);
    expect(local.requests).toHaveLength(2);
  });

  it("is not repeated when the wait is longer than the time that is left", async () => {
    local.reply = () => ({ status: 429, headers: { "retry-after": "3600" } });
    expect(await waitForReport(await sendStep())).toMatchObject(failedWith("rate_limited"));
    expect(local.requests).toHaveLength(1);
  });

  it("ends when the provider keeps refusing for as long as a call may take", async () => {
    local.reply = () => ({ status: 429, headers: { "retry-after": "1" } });
    const step = await sendStep(saved.local, { timeLimitSeconds: 3 });
    expect(await waitForReport(step)).toMatchObject(failedWith("rate_limited"));
    expect(local.requests.length).toBeGreaterThan(1);
  });

  it("is not repeated when the key is wrong", async () => {
    const details = [{ reason: "API_KEY_INVALID" }];
    gemini.reply = () => ({ status: 400, body: { error: { message: "bad", details } } });
    expect(await waitForReport(await sendStep(saved.gemini))).toMatchObject(
      failedWith("invalid_credentials"),
    );
    expect(gemini.requests).toHaveLength(1);
  });
});

it("an unexpected error on the last try is still reported to Core", async () => {
  const stepId = randomUUID();
  const fast = await worker.get(Deployments, { strict: false }).find(saved.local);
  if (!fast) throw new Error("The local AI must be saved");
  const mistake = vi.spyOn(fast.adapter, "run").mockRejectedValue(new Error("A mistake"));
  const message: MessageOf<"ai.run-step.v1"> = {
    id: randomUUID(),
    name: "ai.run-step.v1",
    occurred_at: new Date().toISOString(),
    organization_id: organizationId,
    request_id: "test-1",
    payload: createPayload(stepId, saved.local),
  };
  const run = (number: number, isLast: boolean) =>
    worker.get(RunStep, { strict: false }).run(message, {
      number,
      isLast,
      signal: new AbortController().signal,
    });

  await expect(run(1, false)).rejects.toThrow("A mistake");
  expect(await readReports({ stepId })).toEqual([]);
  // The end of a step only counts when it is saved.
  const broken = vi
    .spyOn(worker.get(Database), "asOrganization")
    .mockRejectedValue(new Error("No database"));
  await expect(run(8, true)).rejects.toThrow(RetryLater);
  broken.mockRestore();
  await expect(run(8, true)).rejects.toThrow("A mistake");
  expect(await readReports({ stepId })).toMatchObject([failedWith("provider_unavailable")]);
  mistake.mockRestore();
});

it("an answer is saved when the database is back, without a second call", async () => {
  const database = worker.get(Database);
  local.reply = () => {
    const broken = vi.spyOn(database, "asOrganization").mockRejectedValue(new Error("No database"));
    setTimeout(() => {
      broken.mockRestore();
    }, 1_500);
    return sink;
  };
  const step = await sendStep();
  expect((await waitForReport(step)).name).toBe("core.step-completed.v1");
  expect(local.requests).toHaveLength(1);
  expect(await readExecutions(step)).toHaveLength(1);
});

describe("the time limit", () => {
  it("stops a step that waited too long, without a call", async () => {
    const step = await sendStep(saved.local, { msLeft: -1 });
    expect(await waitForReport(step)).toMatchObject(failedWith("timeout"));
    expect(await readExecutions(step)).toMatchObject([{ status: "failed", latencyMs: null }]);
    expect(local.requests).toHaveLength(0);
  });

  it("stops a call that takes too long", async () => {
    local.reply = () => "hang";
    const step = await sendStep(saved.local, { timeLimitSeconds: 1 });
    expect(await waitForReport(step)).toMatchObject(failedWith("timeout"));
    expect(local.requests).toHaveLength(1);
  });

  it("starts with the call, not while a step waits for its turn", async () => {
    local.reply = inOrder("hang", sink);
    const first = await sendStep(saved.local, { timeLimitSeconds: 2 });
    await vi.waitFor(() => {
      expect(local.requests).toHaveLength(1);
    });
    const second = await sendStep(saved.local, { timeLimitSeconds: 1 });
    expect(await waitForReport(first)).toMatchObject(failedWith("timeout"));
    expect((await waitForReport(second)).name).toBe("core.step-completed.v1");
  });

  it("ends at once when the photo was deleted", async () => {
    images.reply = () => ({ status: 404 });
    const step = await sendStep();
    expect(await waitForReport(step)).toMatchObject(failedWith("image_deleted"));
    expect(images.requests).toHaveLength(1);
    expect(local.requests).toHaveLength(0);
  });

  it("ends the tries when the photo cannot be loaded", async () => {
    images.reply = () => ({ status: 503 });
    const step = await sendStep(saved.local, { timeLimitSeconds: 3 });
    expect(await waitForReport(step)).toMatchObject(failedWith("image_unavailable"));
    expect(images.requests.length).toBeGreaterThan(1);
    expect(local.requests).toHaveLength(0);
  });
});

it("the two local AIs take turns, and waiting costs a step no time", async () => {
  local.reply = inOrder("hang", sink);
  const first = await sendStep(saved.local, { timeLimitSeconds: 3 });
  await vi.waitFor(() => {
    expect(local.requests).toHaveLength(1);
  });
  const second = await sendStep(saved.careful, { timeLimitSeconds: 1 });
  await delay(1_500);
  // This computer has room for one of them.
  expect(local.requests).toHaveLength(1);
  expect(await waitForReport(first)).toMatchObject(failedWith("timeout"));
  expect(await waitForReport(second)).toMatchObject({
    name: "core.step-completed.v1",
    payload: { model: "LFM3-VL 2B Q8" },
  });
  expect(local.requests.map(({ body }) => (JSON.parse(body) as { model: string }).model)).toEqual([
    "LFM3-VL-2B-Q4",
    "LFM3-VL-2B-Q8",
  ]);
}, 15_000);

it("a busy local AI does not delay the online AI", async () => {
  local.reply = () => "hang";
  const slow = await sendStep(saved.local, { timeLimitSeconds: 4 });
  await vi.waitFor(() => {
    expect(local.requests).toHaveLength(1);
  });
  await waitForReport(await sendStep(saved.gemini), 2_500);
  expect(await readReports(slow)).toEqual([]);
  await waitForReport(slow);
}, 15_000);

describe("an AI that a person adds while the workers run", () => {
  it("is used at once, and by a worker that starts later", async () => {
    gemini.reply = () => geminiModels;
    const id = await addGemini();
    gemini.reply = () => nothingFound;
    expect((await waitForReport(await sendStep(id))).name).toBe("core.step-completed.v1");

    gemini.reply = inOrder("hang", nothingFound);
    gemini.requests.length = 0;
    const step = await sendStep(id);
    await vi.waitFor(() => {
      expect(gemini.requests).toHaveLength(1);
    });
    await worker.close();
    worker = await startWorker();
    expect((await waitForReport(step)).name).toBe("core.step-completed.v1");
  }, 20_000);

  it("ends the steps that wait for it when it is deleted", async () => {
    gemini.reply = () => geminiModels;
    const id = await addGemini();
    // The photo is loaded first, so the AI is deleted while the first step runs.
    images.reply = () => "hang";
    await sendStep(id, { timeLimitSeconds: 2 });
    await vi.waitFor(() => {
      expect(images.requests).toHaveLength(1);
    });
    await changes().delete(id);
    const waiting = createPayload(randomUUID(), id);
    const queues = worker.get(StepQueues, { strict: false });
    const [limits] = (await worker.get(Deployments, { strict: false }).listQueues()).filter(
      (each) => each.queue === id,
    );
    if (!limits) throw new Error("The queue of a deleted AI must stay open");
    await queues.open(limits).add(waiting.step_id, {
      id: randomUUID(),
      name: "ai.run-step.v1",
      occurred_at: new Date().toISOString(),
      organization_id: organizationId,
      request_id: "test-1",
      payload: waiting,
    });
    const report = await waitForReport({ stepId: waiting.step_id, send: () => Promise.resolve() });
    expect(report.payload).toMatchObject({ error_type: "ai_deleted", execution_id: null });
  });
});

it("a step continues in another worker when its own worker stops", async () => {
  local.reply = inOrder("hang", sink);
  const step = await sendStep();
  await vi.waitFor(() => {
    expect(local.requests).toHaveLength(1);
  });
  await worker.close();
  expect(await readReports(step)).toEqual([]);
  worker = await startWorker();
  expect((await waitForReport(step)).name).toBe("core.step-completed.v1");
  expect(await readExecutions(step)).toHaveLength(1);
}, 20_000);

it("the log never has the photo, its link, the key or the answer", () => {
  const log = logLines.join("");
  expect(log).toContain("Step completed");
  expect(log).toContain("Step failed");
  const secrets = [photo.toString(), photo.toString("base64"), "signed-link", secret];
  for (const text of [...secrets, "test-gemini-key", "I see a kitchen", "bbox_2d"]) {
    expect(log).not.toContain(text);
  }
});
