import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";
import {
  activateAiModelRequestSchema,
  type AiModel,
  type AiPlatform,
  changeAiModelRequestSchema,
  createAiModelRequestSchema,
  type CreateImageRequest,
  findModelsRequestSchema,
  type Image,
  INTERNAL_TOKEN_HEADER,
  type Problem,
} from "@vie/contracts";
import { verifyInternalToken } from "@vie/infrastructure";

type FakeProblem = Pick<Problem, "status" | "code" | "detail" | "errors">;

/** Small copies of the Image and AI services, together on one address. Only for tests. */
export interface FakeServices {
  url: string;
  images: Map<string, Image>;
  addImage(changes?: Partial<Image>): Image;
  /** Starts with the local AI, which is active, and Google Gemini without a key. */
  aiModels: AiModel[];
  addAiModel(changes?: Partial<AiModel>): AiModel;
  /** The key of each saved AI, by its ID. */
  keys: Map<string, string>;
  /** How long a platform needs to answer. It accepts every key except "wrong-key". */
  platformDelayMs: number;
  /** When set, every request gets this error. */
  problem: FakeProblem | null;
  /** Runs right after an answer about a photo. */
  afterImageAnswer: (image: Image) => void;
  stop(): Promise<void>;
}

export async function startFakeServices(secret: string): Promise<FakeServices> {
  const server = createServer((request, response) => {
    const answer = (status: number, body: unknown): void => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const answerProblem = (problem: FakeProblem): void => {
      const { status, code } = problem;
      answer(status, { type: "about:blank", title: code, request_id: "x", ...problem });
    };
    void text(request).then(async (body) => {
      const path = request.url ?? "";
      if (path === "/health/ready") {
        answer(fake.problem?.status ?? 200, {});
        return;
      }
      const service = path.startsWith("/internal/v1/images") ? "image" : "ai";
      const token = String(request.headers[INTERNAL_TOKEN_HEADER]);
      if (!verifyInternalToken(secret, token, service)) {
        answerProblem({ status: 401, code: "unauthorized", detail: "Wrong token" });
        return;
      }
      if (fake.problem) {
        answerProblem(fake.problem);
        return;
      }
      if (service === "ai") {
        try {
          const result = await runAiRoute(fake, request.method ?? "", path, body);
          const isNew = request.method === "POST" && !path.endsWith("/available");
          if (result) answer(isNew ? 201 : 200, result);
          else response.writeHead(204).end();
        } catch (error) {
          if (!(error instanceof Refusal)) throw error;
          answerProblem(error.problem);
        }
        return;
      }
      const [id, action] = path.split("/").slice(4);
      if (!id) {
        const { file_name } = JSON.parse(body) as CreateImageRequest;
        const image = fake.addImage({ file_name, status: "waiting_for_upload" });
        const upload = {
          url: `/files/${image.id}`,
          method: "PUT",
          headers: {},
          expires_at: new Date().toISOString(),
        };
        answer(201, { image, upload });
        return;
      }
      const image = fake.images.get(id);
      if (!image) {
        const detail = "There is no photo with this ID.";
        answerProblem({ status: 404, code: "not_found", detail });
        return;
      }
      if (request.method === "DELETE") {
        fake.images.delete(id);
        response.writeHead(204).end();
        return;
      }
      if (action === "complete") image.status = "processing";
      answer(200, image);
      fake.afterImageAnswer(image);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const fake: FakeServices = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    images: new Map(),
    addImage: (changes = {}) => {
      const image: Image = {
        id: randomUUID(),
        status: "ready",
        file_name: "kitchen.jpg",
        width: 800,
        height: 600,
        rejected_reason: null,
        display_url: null,
        thumbnail_url: null,
        created_at: new Date().toISOString(),
        ...changes,
      };
      fake.images.set(image.id, image);
      return image;
    },
    aiModels: [],
    addAiModel: (changes = {}) => {
      const aiModel: AiModel = {
        id: randomUUID(),
        platform: "groq",
        platform_name: "Groq",
        ai: "online",
        model: "small-vision",
        model_name: "small-vision",
        note: null,
        address: null,
        has_key: true,
        is_active: false,
        available: true,
        unavailable_reason: null,
        needs_loading: false,
        ...changes,
      };
      fake.aiModels.push(aiModel);
      return aiModel;
    },
    keys: new Map(),
    platformDelayMs: 0,
    problem: null,
    afterImageAnswer: () => undefined,
    stop: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      }),
  };
  fake.addAiModel({
    platform: "local",
    platform_name: "Local AI – Fast",
    ai: "local",
    model: "LFM3-VL-2B-Q4",
    model_name: "LFM3-VL 2B Q4",
    note: "Quicker.",
    has_key: false,
    is_active: true,
  });
  fake.addAiModel({
    platform: "gemini",
    platform_name: "Google Gemini",
    model: "gemini-flash-lite",
    model_name: "Gemini Flash-Lite",
    has_key: false,
    available: false,
    unavailable_reason: "no_key",
  });
  return fake;
}

const PLATFORMS: AiPlatform[] = [
  {
    id: "groq",
    name: "Groq",
    ai: "online",
    needs_key: true,
    needs_address: false,
    suggested_model: "small-vision",
    key_page: "https://groq.example/keys",
  },
];
/** The models on every platform. */
const MODELS = ["small-vision", "large-vision"];

class Refusal extends Error {
  constructor(readonly problem: FakeProblem) {
    super(problem.detail);
  }
}

/** Gives the body of the answer, or undefined when it is empty. */
async function runAiRoute(
  fake: FakeServices,
  method: string,
  path: string,
  body: string,
): Promise<unknown> {
  const [id = ""] = /[0-9a-f-]{36}/.exec(path) ?? [];
  const findSaved = (savedId: string): AiModel => {
    const saved = fake.aiModels.find((each) => each.id === savedId);
    if (saved) return saved;
    const detail = "There is no AI with this ID.";
    throw new Refusal({ status: 404, code: "not_found", detail });
  };
  const askPlatform = async (key?: string, model?: string): Promise<void> => {
    await delay(fake.platformDelayMs);
    const errors = [
      ...(key === "wrong-key" ? [{ path: "key", message: "This key is wrong." }] : []),
      ...(model && !MODELS.includes(model)
        ? [{ path: "model", message: "There is no such model." }]
        : []),
    ];
    if (errors.length === 0) return;
    const detail = "Some fields are not valid.";
    throw new Refusal({ status: 400, code: "invalid_request", detail, errors });
  };

  switch (`${method} ${path.replace("/internal/v1", "").replace(id || " ", ":id")}`) {
    case "GET /local-ai": {
      const local = fake.aiModels.find(({ platform }) => platform === "local");
      return {
        used: local !== undefined,
        available: local?.available ?? false,
        unavailable_reason: local?.unavailable_reason ?? null,
      };
    }
    case "GET /ai-models":
      return { items: fake.aiModels, platforms: PLATFORMS };
    case "POST /ai-models": {
      const { platform, model, key } = createAiModelRequestSchema.parse(JSON.parse(body));
      await askPlatform(key, model);
      const created = fake.addAiModel({
        platform,
        model,
        model_name: model,
        has_key: key !== undefined,
        is_active: !fake.aiModels.some((each) => each.is_active),
      });
      if (key) fake.keys.set(created.id, key);
      return created;
    }
    case "POST /ai-models/available":
      await askPlatform(findModelsRequestSchema.parse(JSON.parse(body)).key);
      return { models: MODELS };
    case "PUT /ai-models/active": {
      const chosen = findSaved(activateAiModelRequestSchema.parse(JSON.parse(body)).id);
      for (const each of fake.aiModels) each.is_active = each === chosen;
      return chosen;
    }
    case "GET /ai-models/:id/available":
      findSaved(id);
      await askPlatform(fake.keys.get(id));
      return { models: MODELS };
    case "PATCH /ai-models/:id": {
      const saved = findSaved(id);
      const { model, key } = changeAiModelRequestSchema.parse(JSON.parse(body));
      await askPlatform(key, model);
      if (model) Object.assign(saved, { model, model_name: model });
      if (key) {
        Object.assign(saved, { has_key: true, available: true, unavailable_reason: null });
        fake.keys.set(id, key);
      }
      return saved;
    }
    case "DELETE /ai-models/:id": {
      const saved = findSaved(id);
      if (saved.is_active || saved.platform === "local") {
        const detail = "This AI cannot be deleted.";
        throw new Refusal({ status: 409, code: "conflict", detail });
      }
      fake.aiModels.splice(fake.aiModels.indexOf(saved), 1);
      fake.keys.delete(id);
      return undefined;
    }
    default:
      throw new Refusal({ status: 404, code: "not_found", detail: "There is no such address." });
  }
}
