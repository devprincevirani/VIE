import { randomUUID } from "node:crypto";
import {
  type AiModel,
  type Analysis,
  type AnalysisList,
  analysisListSchema,
  analysisSchema,
  type ExtractDefinition,
  type FoundObject,
  type Image,
  type Message,
  type MessageName,
  type MessageOf,
  problemSchema,
  type TaskOutput,
} from "@vie/contracts";
import { MessageReceiver, saveMessage } from "@vie/infrastructure";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createWorker } from "../../app.js";
import { type FakeServices, startFakeServices } from "../../fake-services.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { Database } from "../../infrastructure/index.js";
import { TEST_ORGANIZATION_ID } from "../../request-context.js";
import { addPerson } from "../../test-accounts.js";
import {
  createProxy,
  deleteKeys,
  type RunningCore,
  startCore,
  TEST_SECRET,
  testOptions,
  testSettings,
  withPort,
} from "../../test-support.js";
import { Profiles } from "../profiles/index.js";
import { createAnalysis } from "./data/analyses.js";
import { AnalysisMessages, CheckAnalyses } from "./index.js";

const owner = new Database(testSettings.CORE_TEST_MIGRATION_DATABASE_URL);
let fake: FakeServices;
let core: RunningCore;
let database: Database;
/** Of an admin. */
let cookie: string;
/** Handles a message as the worker does, but without waiting for Redis. */
let receive: (message: Message) => Promise<void>;

beforeAll(async () => {
  fake = await startFakeServices(TEST_SECRET);
  core = await startCore({ IMAGE_URL: fake.url, AI_URL: fake.url });
  ({ cookie } = await addPerson(core));
  database = core.app.get(Database);
  const receiver = new MessageReceiver({
    service: "core",
    client: database.client,
    redisUrl: testSettings.REDIS_URL,
    handlers: core.app.get(AnalysisMessages, { strict: false }).handlers,
  });
  receive = (message) => receiver.handle(message);
});
afterEach(() => {
  activate(localAi());
  fake.problem = null;
  fake.afterImageAnswer = () => undefined;
});
afterAll(async () => {
  await core.app.close();
  await owner.onApplicationShutdown();
  await fake.stop();
});

const localAi = (): AiModel => {
  const [local] = fake.aiModels;
  if (!local) throw new Error("There is no local AI");
  return local;
};

function activate(chosen: AiModel): void {
  for (const each of fake.aiModels) each.is_active = each === chosen;
}

const post = (body: unknown, url = core.url): Promise<Response> =>
  fetch(`${url}/api/v1/analyses`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

/** path is what comes after /analyses. */
const read = (path: string): Promise<Response> =>
  fetch(`${core.url}/api/v1/analyses${path}`, { headers: { cookie } });

/** Without an AI, VIE uses the active one. */
async function create(image: Image, ai?: AiModel): Promise<Analysis> {
  const response = await post({ image_ids: [image.id], ai_model_id: ai?.id });
  expect(response.status).toBe(202);
  const analysis = analysisSchema.parse(await response.json());
  expect(response.headers.get("location")).toBe(`/api/v1/analyses/${analysis.id}`);
  return analysis;
}

async function get(id: string): Promise<Analysis> {
  const response = await read(`/${id}`);
  expect(response.status).toBe(200);
  return analysisSchema.strict().parse(await response.json());
}

function message<Name extends MessageName>(
  name: Name,
  payload: MessageOf<Name>["payload"],
  organizationId = TEST_ORGANIZATION_ID,
): Message {
  return {
    id: randomUUID(),
    name,
    occurred_at: new Date().toISOString(),
    organization_id: organizationId,
    request_id: "test",
    payload,
  } as Message;
}

const ready = (image: Image): Message =>
  message("core.image-ready.v1", { image_id: image.id, width: 800, height: 600 });

const found: FoundObject[] = [
  {
    label: "window",
    box: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
    attributes: { condition: "good" },
    confidence: null,
  },
  {
    label: "sink",
    box: { x: 0.5, y: 0.5, width: 0.25, height: 0.125 },
    attributes: {},
    confidence: 0.75,
  },
];

const completed = (stepId: string, output?: TaskOutput): Message =>
  message("core.step-completed.v1", completedPayload(stepId, output));

function completedPayload(
  stepId: string,
  output: TaskOutput = { type: "detect", objects: found },
): MessageOf<"core.step-completed.v1">["payload"] {
  return {
    step_id: stepId,
    execution_id: randomUUID(),
    model: "LFM3-VL 2B Q4",
    revision: null,
    output,
    latency_ms: 1234,
    cost_micros: 5678,
  };
}

async function list(query: string): Promise<AnalysisList> {
  const response = await read(query);
  expect(response.status).toBe(200);
  return analysisListSchema.strict().parse(await response.json());
}

/** The names are longer and shorter, because PostgreSQL sorts the keys by their length. */
const carTask: ExtractDefinition = {
  type: "extract",
  instructions: "List the damages of the car.",
  answer: {
    kind: "group",
    hint: "",
    fields: [
      { name: "Vehicle type", shape: { kind: "text", hint: "such as van" } },
      {
        name: "damages",
        shape: {
          kind: "list",
          hint: "",
          item: {
            kind: "group",
            hint: "",
            fields: [
              { name: "part", shape: { kind: "text", hint: "" } },
              { name: "place", shape: { kind: "box", hint: "" } },
              { name: "bad", shape: { kind: "choice", hint: "", choices: ["a bit", "very"] } },
            ],
          },
        },
      },
      { name: "safe", shape: { kind: "yes_no", hint: "" } },
    ],
  },
};
const place = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
const carData = {
  "Vehicle type": "Van",
  damages: [
    { part: "Left door", place, bad: "very" },
    { part: "Roof", place: null, bad: null },
  ],
  safe: false,
};

/** A template of a person, with one version. */
async function addTemplate(
  organizationId = TEST_ORGANIZATION_ID,
): Promise<{ id: string; name: string }> {
  // Creates the organization if this is the first test.
  await core.app.get(Profiles, { strict: false }).getActiveVersionId(organizationId);
  const name = `Cars ${randomUUID()}`;
  const { id } = await owner.client.recognitionProfile.create({
    data: { organizationId, name, description: "" },
  });
  const version = await owner.client.profileVersion.create({
    data: {
      organizationId,
      profileId: id,
      versionNumber: 1,
      status: "published",
      definition: {
        key: "answer",
        task: carTask as unknown as Prisma.InputJsonObject,
        time_limit_seconds: { local: 900, online: 180 },
      },
      definitionHash: name,
      publishedAt: new Date(),
    },
  });
  await owner.client.recognitionProfile.update({
    where: { id },
    data: { activeVersionId: version.id },
  });
  return { id, name };
}

/** The messages that ask the AI service to run this analysis. */
async function runStepMessages(
  analysisId: string,
): Promise<MessageOf<"ai.run-step.v1">["payload"][]> {
  const rows = await owner.client.outboxMessage.findMany({
    where: { message: { path: ["payload", "analysis_id"], equals: analysisId } },
  });
  return rows.map((row) => (row.message as unknown as MessageOf<"ai.run-step.v1">).payload);
}

async function stepIdOf(analysisId: string): Promise<string> {
  const [step, ...others] = await runStepMessages(analysisId);
  expect(others).toEqual([]);
  return step?.step_id ?? "";
}

/** Other test files add analyses to other organizations at the same time. */
const countAnalyses = (): Promise<number> =>
  owner.client.analysis.count({ where: { organizationId: TEST_ORGANIZATION_ID } });

/** Makes an analysis as old as the check needs. */
const makeOld = (id: string, seconds = 31) =>
  owner.client.analysis.update({
    where: { id },
    data: { createdAt: new Date(Date.now() - seconds * 1_000) },
  });

const check = (): Promise<void> =>
  core.app.get(CheckAnalyses, { strict: false }).run(TEST_ORGANIZATION_ID);

describe("the whole path, through the worker and Redis", () => {
  it("goes from a request to a saved result, and a repeated message changes nothing", async () => {
    const prefix = `test-${randomUUID()}`;
    const options = testOptions({ IMAGE_URL: fake.url, AI_URL: fake.url });
    const worker = await createWorker({ ...options, prefix });
    let answers = 0;
    // The AI service, in short. Its answer goes through the outbox of the test database.
    const ai = new MessageReceiver({
      service: "ai",
      client: database.client,
      redisUrl: testSettings.REDIS_URL,
      prefix,
      handlers: {
        "ai.run-step.v1": async ({ organization_id, request_id, payload }, tx) => {
          answers++;
          await saveMessage(tx, {
            name: "core.step-completed.v1",
            organizationId: organization_id,
            requestId: request_id,
            payload: completedPayload(payload.step_id),
          });
        },
      },
    });
    ai.onModuleInit();
    try {
      const image = fake.addImage({ status: "processing" });
      const analysis = await create(image);
      expect(analysis).toMatchObject({
        status: "queued",
        ai: "local",
        ai_name: "Local AI – Fast",
        started_at: null,
      });

      await owner.client.$transaction((tx) =>
        saveMessage(tx, {
          name: "core.image-ready.v1",
          organizationId: TEST_ORGANIZATION_ID,
          requestId: "test",
          payload: { image_id: image.id, width: 800, height: 600 },
        }),
      );
      const result = await vi.waitFor(
        async () => {
          const current = await get(analysis.id);
          expect(current.status).toBe("completed");
          return current;
        },
        { timeout: 10_000, interval: 50 },
      );
      expect(result.images[0]?.objects).toMatchObject(found);
      expect(result.error).toBeNull();

      // Sends every message again, with the same IDs.
      const before = answers;
      const { count } = await owner.client.outboxMessage.updateMany({ data: { sentAt: null } });
      expect(count).toBeGreaterThanOrEqual(3);
      await vi.waitFor(
        async () => {
          expect(await owner.client.outboxMessage.count({ where: { sentAt: null } })).toBe(0);
        },
        { timeout: 10_000, interval: 50 },
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(answers).toBe(before);
      expect(await get(analysis.id)).toEqual(result);
    } finally {
      await ai.onApplicationShutdown();
      await worker.close();
      await deleteKeys(prefix);
    }
  }, 30_000);
});

describe("a worker that starts without PostgreSQL and Redis", () => {
  it("works as soon as they are back", async () => {
    const prefix = `test-${randomUUID()}`;
    const postgres = await createProxy(testSettings.CORE_TEST_DATABASE_URL);
    const redis = await createProxy(testSettings.REDIS_URL);
    await Promise.all([postgres.stop(), redis.stop()]);
    const worker = await createWorker({
      ...testOptions({
        IMAGE_URL: fake.url,
        CORE_DATABASE_URL: withPort(testSettings.CORE_TEST_DATABASE_URL, postgres.port),
        REDIS_URL: withPort(testSettings.REDIS_URL, redis.port),
      }),
      prefix,
    });
    try {
      const image = fake.addImage({ status: "processing" });
      const { id } = await create(image);
      await owner.client.$transaction((tx) =>
        saveMessage(tx, {
          name: "core.image-ready.v1",
          organizationId: TEST_ORGANIZATION_ID,
          requestId: "test",
          payload: { image_id: image.id, width: 800, height: 600 },
        }),
      );
      await Promise.all([postgres.start(), redis.start()]);
      await vi.waitFor(
        async () => {
          expect((await get(id)).status).toBe("running");
        },
        { timeout: 15_000, interval: 50 },
      );
    } finally {
      await worker.close();
      await Promise.all([postgres.stop(), redis.stop()]);
      await deleteKeys(prefix);
    }
  }, 30_000);
});

describe("creating an analysis", () => {
  it("starts at once when the photo is ready, with the chosen AI", async () => {
    const image = fake.addImage();
    const groq = fake.addAiModel();
    const analysis = await create(image, groq);
    expect(analysis).toMatchObject({ status: "running", ai: "online", ai_name: "Groq" });

    const [step] = await runStepMessages(analysis.id);
    expect(step).toMatchObject({
      deployment: groq.id,
      task: { type: "detect", image_id: image.id },
      time_limit_seconds: 180,
    });
  });

  it("uses the active AI without a choice, and keeps it when another one becomes active", async () => {
    const image = fake.addImage({ status: "processing" });
    const first = await create(image);
    const groq = fake.addAiModel();
    activate(groq);
    const second = await create(image);
    activate(localAi());

    await receive(ready(image));
    for (const [{ id }, ai, name] of [
      [first, localAi(), "Local AI – Fast"],
      [second, groq, "Groq"],
    ] as const) {
      expect(await runStepMessages(id)).toMatchObject([{ deployment: ai.id }]);
      expect(await get(id)).toMatchObject({ status: "running", ai: ai.ai, ai_name: name });
    }
  });

  it("keeps the name of an AI that was deleted", async () => {
    const image = fake.addImage({ status: "processing" });
    const groq = fake.addAiModel();
    const { id } = await create(image, groq);
    fake.aiModels.splice(fake.aiModels.indexOf(groq), 1);
    await receive(ready(image));
    const step_id = await stepIdOf(id);
    const failure = { step_id, execution_id: null, model: null };
    await receive(message("core.step-failed.v1", { ...failure, error_type: "ai_deleted" }));
    expect(await get(id)).toMatchObject({
      ai_name: "Groq",
      error: {
        code: "ai_deleted",
        detail: "This AI was deleted. Choose another one and try again.",
      },
    });
  });

  it("starts when the photo becomes ready just before the analysis is saved", async () => {
    const image = fake.addImage({ status: "processing" });
    // The message about it came too early, so only the second question can find out.
    fake.afterImageAnswer = () => {
      image.status = "ready";
    };
    expect((await create(image)).status).toBe("running");
  });

  it("waits for a photo that is not uploaded yet", async () => {
    const image = fake.addImage({ status: "waiting_for_upload" });
    const analysis = await create(image);
    expect(analysis.status).toBe("queued");
    await receive(ready(image));
    expect((await get(analysis.id)).status).toBe("running");
  });

  it("ends at once when the photo was rejected", async () => {
    const image = fake.addImage({ status: "rejected", rejected_reason: "too_many_pixels" });
    expect(await create(image)).toMatchObject({
      status: "failed",
      started_at: null,
      error: {
        code: "image_rejected",
        detail: "The photo is too large. It can have 50 million pixels, and 30,000 on one side.",
      },
    });
  });

  it("refuses an unknown photo, an unknown AI and a wrong request", async () => {
    const before = await countAnalyses();
    for (const [body, path] of [
      [{ image_ids: [randomUUID()] }, "image_ids.0"],
      [{ image_ids: [] }, "image_ids"],
      [{ image_ids: [fake.addImage().id], ai_model_id: "groq" }, "ai_model_id"],
      [{ image_ids: [fake.addImage().id], ai_model_id: randomUUID() }, "ai_model_id"],
    ] as const) {
      const response = await post(body);
      expect(response.status).toBe(400);
      expect(problemSchema.parse(await response.json())).toMatchObject({
        code: "invalid_request",
        errors: [{ path }],
      });
    }
    expect(await countAnalyses()).toBe(before);
  });

  it("says what to do when there is no AI, or none in use", async () => {
    const before = await countAnalyses();
    const saved = fake.aiModels.splice(0);
    const refused = async () => {
      const response = await post({ image_ids: [fake.addImage().id] });
      return problemSchema.parse(await response.json());
    };
    try {
      expect(await refused()).toMatchObject({
        status: 409,
        code: "conflict",
        detail: "VIE has no AI yet. An admin can add one on the page AI models.",
      });
      fake.addAiModel();
      expect(await refused()).toMatchObject({
        status: 409,
        code: "conflict",
        detail: "No AI is in use. An admin can choose one on the page AI models.",
      });
    } finally {
      fake.aiModels.splice(0, Infinity, ...saved);
    }
    expect(await countAnalyses()).toBe(before);
  });

  it.each([
    ["Image", "AI_URL", "Photos are not available right now. Try again later."],
    ["AI", "IMAGE_URL", "VIE's AI service is not running. Try again in a moment."],
  ])("answers 503 when the %s service is down, and saves nothing", async (_name, up, detail) => {
    const before = await countAnalyses();
    const down = await startCore({ [up]: fake.url });
    try {
      const response = await post({ image_ids: [fake.addImage().id] }, down.url);
      expect(problemSchema.parse(await response.json())).toMatchObject({
        status: 503,
        code: "service_unavailable",
        detail,
      });
      expect(await countAnalyses()).toBe(before);
    } finally {
      await down.app.close();
    }
  });
});

describe("messages", () => {
  it("start an analysis once, also when two arrive at the same time", async () => {
    const image = fake.addImage({ status: "processing" });
    const analysis = await create(image);
    await Promise.all([receive(ready(image)), receive(ready(image)), receive(ready(image))]);
    expect(await runStepMessages(analysis.id)).toHaveLength(1);
    expect(await owner.client.analysisStep.count({ where: { analysisId: analysis.id } })).toBe(1);
  });

  it("save the same objects in the answer and as rows, and keep the cost private", async () => {
    const { id } = await create(fake.addImage());
    await receive(completed(await stepIdOf(id)));

    const result = await get(id);
    expect(result).toMatchObject({
      status: "completed",
      executions: [
        { task: "detect", model: "LFM3-VL 2B Q4", status: "completed", latency_ms: 1234 },
      ],
    });
    const saved = await owner.client.analysis.findUniqueOrThrow({
      where: { id },
      include: { result: true, objects: true, steps: true },
    });
    expect(saved.result?.result).toEqual(result);
    expect(saved.steps).toMatchObject([
      { status: "completed", executionId: result.executions[0]?.id },
    ]);
    const rows = saved.objects.map((row) => ({
      id: row.id,
      label: row.label,
      box: { x: row.boxX, y: row.boxY, width: row.boxWidth, height: row.boxHeight },
      attributes: row.attributes,
      confidence: row.confidence,
      outline: row.outline,
      execution_id: row.executionId,
    }));
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(expect.arrayContaining(result.images[0]?.objects ?? []));

    expect(saved.providerCostMicros).toBe(5678n);
    expect(JSON.stringify(result)).not.toMatch(/cost|5678/);
  });

  it("explain a failure of the model", async () => {
    const { id } = await create(fake.addImage(), fake.addAiModel());
    const step_id = await stepIdOf(id);
    const failure = { step_id, execution_id: randomUUID(), model: "small-vision" };
    await receive(message("core.step-failed.v1", { ...failure, error_type: "rate_limited" }));
    expect(await get(id)).toMatchObject({
      status: "failed",
      error: {
        code: "rate_limited",
        detail: "Groq has reached its limit. Try again later or choose another AI.",
      },
      executions: [{ id: failure.execution_id, model: "small-vision", status: "failed" }],
    });
  });

  it("end the waiting analyses of a rejected photo", async () => {
    const image = fake.addImage({ status: "processing" });
    const analyses = [await create(image), await create(image)];
    const other = await create(fake.addImage({ status: "processing" }));
    await receive(
      message("core.image-rejected.v1", { image_id: image.id, reason: "unsupported_format" }),
    );
    for (const { id } of analyses) {
      expect((await get(id)).error).toEqual({
        code: "image_rejected",
        detail: "This file is not a photo in a format that VIE can read.",
      });
    }
    expect((await get(other.id)).status).toBe("queued");
  });

  it("never change a finished analysis", async () => {
    const { id } = await create(fake.addImage());
    const stepId = await stepIdOf(id);
    await Promise.all([receive(completed(stepId)), receive(completed(stepId))]);
    const result = await get(id);
    expect(result.executions).toHaveLength(1);

    await receive(completed(stepId));
    await receive(
      message("core.step-failed.v1", {
        step_id: stepId,
        execution_id: null,
        model: null,
        error_type: "timeout",
      }),
    );
    expect(await get(id)).toEqual(result);
    expect(await owner.client.detectedObject.count({ where: { analysisId: id } })).toBe(2);
  });
});

describe("an analysis with a template of a person", () => {
  const createWith = async (profileId: string): Promise<Analysis> => {
    const response = await post({ image_ids: [fake.addImage().id], profile_id: profileId });
    expect(response.status).toBe(202);
    return analysisSchema.parse(await response.json());
  };

  it("gives exactly the answer that the person designed, and its boxes as objects", async () => {
    const template = await addTemplate();
    const { id } = await createWith(template.id);
    const [step] = await runStepMessages(id);
    expect(step?.task).toEqual({ ...carTask, image_id: expect.any(String) as string });
    expect(await get(id)).toMatchObject({ status: "running", data: null });

    // The keys come in another order, as from the database of the AI service.
    const { safe, damages, ...rest } = carData;
    const data = { safe, damages, ...rest };
    await receive(completed(step?.step_id ?? "", { type: "extract", data }));

    const result = await get(id);
    expect(result).toMatchObject({
      status: "completed",
      profile: { ...template, version: 1 },
      executions: [{ task: "extract", status: "completed" }],
      validation: { schema_valid: true, rule_violations: [] },
    });
    expect(result.images[0]?.objects).toMatchObject([
      { label: "Left door", attributes: { bad: "very" }, box: place, confidence: null },
    ]);
    const response = await read(`/${id}`);
    expect(await response.text()).toContain(`"data":${JSON.stringify(carData)}`);

    expect((await list("?limit=1")).items).toMatchObject([
      { id, profile_name: template.name, task: "extract", object_count: 1 },
    ]);
  });

  it("says that the task failed when the model failed", async () => {
    const { id } = await createWith((await addTemplate()).id);
    const failure = { step_id: await stepIdOf(id), execution_id: randomUUID(), model: "small" };
    await receive(message("core.step-failed.v1", { ...failure, error_type: "invalid_output" }));
    expect(await get(id)).toMatchObject({
      status: "failed",
      data: null,
      error: { code: "invalid_output" },
      executions: [{ task: "extract", status: "failed" }],
    });
  });

  it("shows the name of today, also when its result has no name or the template is deleted", async () => {
    const template = await addTemplate();
    const { id } = await createWith(template.id);
    await receive(completed(await stepIdOf(id), { type: "extract", data: carData }));
    await owner.client.$executeRaw`
      UPDATE analysis_results SET result = result #- '{profile,name}'
      WHERE analysis_id = ${id}::uuid`;
    expect((await get(id)).profile).toEqual({ ...template, version: 1 });

    const name = `Vans ${randomUUID()}`;
    await owner.client.recognitionProfile.update({
      where: { id: template.id },
      data: { name, archivedAt: new Date() },
    });
    expect((await get(id)).profile).toEqual({ id: template.id, name, version: 1 });
    expect((await list("?limit=1")).items).toMatchObject([{ id, profile_name: name }]);
  });

  it("does not start with a template that is unknown, deleted or of another organization", async () => {
    const deleted = await addTemplate();
    await owner.client.recognitionProfile.update({
      where: { id: deleted.id },
      data: { archivedAt: new Date() },
    });
    const foreign = await addTemplate(randomUUID());
    const before = await countAnalyses();
    for (const profile_id of [randomUUID(), deleted.id, foreign.id]) {
      const response = await post({ image_ids: [fake.addImage().id], profile_id });
      expect(response.status).toBe(400);
      expect(problemSchema.parse(await response.json())).toMatchObject({
        code: "invalid_request",
        errors: [{ path: "profile_id", message: "There is no template with this ID." }],
      });
    }
    expect(await countAnalyses()).toBe(before);
  });
});

describe("an analysis from before people could choose an AI", () => {
  it("shows the name of its AI, and its saved result does not change", async () => {
    const { id } = await create(fake.addImage());
    await receive(completed(await stepIdOf(id)));
    const result = await get(id);
    await owner.client.$executeRaw`
      UPDATE analysis_results SET result = result - 'ai_name' WHERE analysis_id = ${id}::uuid`;

    expect(await get(id)).toEqual(result);
    expect(result.ai_name).toBe("Local AI – Fast");
    const where = { analysisId: id };
    const saved = await owner.client.analysisResult.findUniqueOrThrow({ where });
    expect(saved.result).not.toHaveProperty("ai_name");
  });

  it("ends with an explanation when it still waits for its photo", async () => {
    const image = fake.addImage({ status: "processing" });
    const { id } = await create(image);
    await owner.client.analysis.update({ where: { id }, data: { aiModelId: null } });
    await receive(ready(image));
    expect(await get(id)).toMatchObject({
      status: "failed",
      ai_name: "Local AI – Fast",
      error: {
        code: "internal_error",
        detail: "VIE was updated while this photo waited. Try again.",
      },
    });
    expect(await runStepMessages(id)).toEqual([]);
  });
});

describe("the regular check", () => {
  it("ends a step long past its deadline once, and ignores the answer that comes later", async () => {
    const late = await create(fake.addImage());
    const recent = await create(fake.addImage());
    const stepId = await stepIdOf(late.id);
    const setDeadline = (analysisId: string, secondsAgo: number) =>
      owner.client.analysisStep.updateMany({
        where: { analysisId },
        data: { deadlineAt: new Date(Date.now() - secondsAgo * 1_000) },
      });
    await setDeadline(late.id, 61);
    // The AI service still has time to report this one itself.
    await setDeadline(recent.id, 30);

    await Promise.all([check(), check()]);
    const result = await get(late.id);
    expect(result).toMatchObject({
      status: "failed",
      error: {
        code: "timeout",
        detail: "Local AI – Fast took too long. Try again or choose another AI.",
      },
      executions: [],
    });
    expect((await get(recent.id)).status).toBe("running");

    await receive(completed(stepId));
    expect(await get(late.id)).toEqual(result);
    expect(await owner.client.detectedObject.count({ where: { analysisId: late.id } })).toBe(0);
  });

  it("finds out about photos when no message came", async () => {
    const images = Array.from({ length: 5 }, () => fake.addImage({ status: "processing" }));
    const analyses = await Promise.all(images.map((image) => create(image)));
    await Promise.all(analyses.slice(0, 4).map(({ id }) => makeOld(id)));
    const [isReady, rejected, gone, , young] = images as [Image, Image, Image, Image, Image];
    isReady.status = "ready";
    young.status = "ready";
    Object.assign(rejected, { status: "rejected", rejected_reason: "damaged" });
    fake.images.delete(gone.id);

    await Promise.all([check(), check()]);
    const results = await Promise.all(analyses.map(({ id }) => get(id)));
    expect(results.map(({ status, error }) => [status, error?.detail])).toEqual([
      ["running", undefined],
      ["failed", "The photo is damaged and cannot be opened."],
      ["failed", "The photo no longer exists."],
      ["queued", undefined],
      ["queued", undefined],
    ]);
    expect(await runStepMessages(analyses[0]?.id ?? "")).toHaveLength(1);
  });
});

describe("a photo that never becomes ready", () => {
  const tooLate = {
    status: "failed",
    error: {
      code: "image_unavailable",
      detail: "The photo was not ready within an hour. Upload it again.",
    },
  };

  it("ends its analysis after an hour, and starts nothing when it arrives later", async () => {
    const image = fake.addImage({ status: "waiting_for_upload" });
    const old = await create(image);
    const younger = await create(image);
    await makeOld(old.id, 3_601);
    await makeOld(younger.id, 3_500);
    await Promise.all([check(), check()]);
    expect(await get(old.id)).toMatchObject(tooLate);
    expect((await get(younger.id)).status).toBe("queued");

    await receive(ready(image));
    expect(await get(old.id)).toMatchObject(tooLate);
    expect(await runStepMessages(old.id)).toEqual([]);
  });

  it("ends its analysis also while the Image service is down", async () => {
    const { id } = await create(fake.addImage({ status: "processing" }));
    await makeOld(id, 3_601);
    fake.problem = { status: 503, code: "service_unavailable", detail: "Down" };
    await check();
    expect(await get(id)).toMatchObject(tooLate);
  });

  it("does not stop the check of other photos, or end one that became ready", async () => {
    const [broken, good] = [
      fake.addImage({ status: "processing" }),
      fake.addImage({ status: "processing" }),
    ];
    const analyses = [await create(broken), await create(good)] as const;
    await Promise.all(analyses.map(({ id }) => makeOld(id, 3_601)));
    broken.status = "not a status" as Image["status"];
    good.status = "ready";
    await check();
    expect(await get(analyses[0].id)).toMatchObject(tooLate);
    expect((await get(analyses[1].id)).status).toBe("running");
  });
});

describe("another organization's analysis", () => {
  it("cannot be seen, listed or changed", async () => {
    const other = randomUUID();
    const image = fake.addImage({ status: "processing" });
    const profileVersionId = await core.app
      .get(Profiles, { strict: false })
      .getActiveVersionId(other);
    const id = await database.asOrganization(other, (tx) =>
      createAnalysis(tx, {
        organizationId: other,
        profileVersionId,
        aiModelId: localAi().id,
        ai: "local",
        aiName: "Local AI – Fast",
        createdBy: null,
        imageId: image.id,
      }),
    );

    const response = await read(`/${id}`);
    expect(problemSchema.parse(await response.json())).toMatchObject({
      status: 404,
      code: "not_found",
    });
    const list = await read("?limit=100");
    expect(await list.text()).not.toContain(id);

    await receive(ready(image));
    expect(await owner.client.analysis.findUnique({ where: { id } })).toMatchObject({
      status: "queued",
    });
    await receive(
      message("core.image-ready.v1", { image_id: image.id, width: 1, height: 1 }, other),
    );
    const stepId = await stepIdOf(id);
    await expect(receive(completed(stepId))).rejects.toThrow();
    expect(await owner.client.analysis.findUnique({ where: { id } })).toMatchObject({
      status: "running",
    });
  });
});

describe("the list", () => {
  it("gives pages from new to old, without gaps or repeats", async () => {
    const images = [fake.addImage(), fake.addImage(), fake.addImage()] as const;
    const oldest = await create(images[0]);
    await receive(completed(await stepIdOf(oldest.id)));
    const middle = await create(images[1]);
    const newest = await create(images[2]);

    const first = await list("?limit=2");
    expect(first.items.map(({ id }) => id)).toEqual([newest.id, middle.id]);
    const second = await list(`?limit=2&cursor=${String(first.next_cursor)}`);
    expect(second.items[0]).toMatchObject({
      id: oldest.id,
      status: "completed",
      ai_name: "Local AI – Fast",
      image_id: images[0].id,
      object_count: 2,
      profile_name: "Renovation",
      task: "detect",
      error: null,
    });

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await list(`?limit=7${cursor ? `&cursor=${cursor}` : ""}`);
      seen.push(...page.items.map(({ id }) => id));
      cursor = page.next_cursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toHaveLength(await countAnalyses());
  });

  it("has 20 on a page unless the request asks for 1 to 100", async () => {
    await Promise.all(Array.from({ length: 21 }, () => create(fake.addImage())));
    expect((await list("")).items).toHaveLength(20);
    for (const query of ["limit=0", "limit=101", "limit=x", "cursor=x"]) {
      expect((await read(`?${query}`)).status).toBe(400);
    }
  });
});
