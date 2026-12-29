import { Injectable, Logger } from "@nestjs/common";
import {
  type ActivateAiModelRequest,
  type AiModel,
  aiModelSchema,
  type AiModelsResponse,
  aiModelsResponseSchema,
  type AvailableModels,
  availableModelsSchema,
  type ChangeAiModelRequest,
  type CreateAiModelRequest,
  type FindModelsRequest,
} from "@vie/contracts";
import { InternalCallError } from "@vie/infrastructure";
import { ProblemException } from "@vie/service-kit";
import { z } from "zod";
import { AiService } from "../../infrastructure/index.js";
import type { RequestContext, UserContext } from "../../request-context.js";

/** Problems that the AI service explains to the person. The others are ours. */
const EXPLAINED_PROBLEMS = [400, 404, 409, 503];

/** The AI service gives a platform 15 seconds to answer, and then says so itself. */
const PLATFORM_TIMEOUT_MS = 20_000;

/**
 * Saved AIs belong to the AI service. Core only passes requests on. A body can hold a key, so it
 * must never be in a log line or an error.
 */
@Injectable()
export class AiModels {
  readonly #logger = new Logger(AiModels.name);

  constructor(private readonly aiService: AiService) {}

  list(context: RequestContext): Promise<AiModelsResponse> {
    return this.#answer(this.aiService.request(aiModelsResponseSchema, "/ai-models", context));
  }

  /** A User chooses an AI by its name. Where a server of the company is, only an admin needs. */
  async listFor(context: UserContext): Promise<AiModelsResponse> {
    const { items, ...rest } = await this.list(context);
    if (context.user.role === "admin") return { items, ...rest };
    return { items: items.map((each) => ({ ...each, address: null })), ...rest };
  }

  create(context: RequestContext, body: CreateAiModelRequest): Promise<AiModel> {
    return this.#answer(
      this.aiService.request(aiModelSchema, "/ai-models", {
        ...context,
        method: "POST",
        body,
        timeoutMs: PLATFORM_TIMEOUT_MS,
      }),
    );
  }

  change(context: RequestContext, id: string, body: ChangeAiModelRequest): Promise<AiModel> {
    return this.#answer(
      this.aiService.request(aiModelSchema, `/ai-models/${id}`, {
        ...context,
        method: "PATCH",
        body,
        timeoutMs: PLATFORM_TIMEOUT_MS,
      }),
    );
  }

  delete(context: RequestContext, id: string): Promise<void> {
    return this.#answer(
      this.aiService.request(z.undefined(), `/ai-models/${id}`, { ...context, method: "DELETE" }),
    );
  }

  activate(context: RequestContext, body: ActivateAiModelRequest): Promise<AiModel> {
    return this.#answer(
      this.aiService.request(aiModelSchema, "/ai-models/active", {
        ...context,
        method: "PUT",
        body,
      }),
    );
  }

  /** The models on a platform that is not saved yet. */
  findModels(context: RequestContext, body: FindModelsRequest): Promise<AvailableModels> {
    return this.#answer(
      this.aiService.request(availableModelsSchema, "/ai-models/available", {
        ...context,
        method: "POST",
        body,
        timeoutMs: PLATFORM_TIMEOUT_MS,
      }),
    );
  }

  /** The models on the platform of a saved AI. */
  findModelsOf(context: RequestContext, id: string): Promise<AvailableModels> {
    return this.#answer(
      this.aiService.request(availableModelsSchema, `/ai-models/${id}/available`, {
        ...context,
        timeoutMs: PLATFORM_TIMEOUT_MS,
      }),
    );
  }

  /** Without an ID, the active AI. null when there is no AI with this ID. */
  async find(context: RequestContext, id: string | undefined): Promise<AiModel | null> {
    const { items } = await this.list(context);
    if (id) return items.find((each) => each.id === id) ?? null;
    const active = items.find((each) => each.is_active);
    if (active) return active;
    throw new ProblemException(
      "conflict",
      items.length === 0
        ? "VIE has no AI yet. An admin can add one on the page AI models."
        : "No AI is in use. An admin can choose one on the page AI models.",
    );
  }

  async #answer<T>(call: Promise<T>): Promise<T> {
    try {
      return await call;
    } catch (error) {
      if (!(error instanceof InternalCallError)) throw error;
      if (error.problem && EXPLAINED_PROBLEMS.includes(error.problem.status)) {
        const { code, detail, errors } = error.problem;
        throw new ProblemException(code, detail, errors);
      }
      this.#logger.warn({ err: error }, "The AI service did not help");
      throw new ProblemException(
        "service_unavailable",
        "VIE's AI service is not running. Try again in a moment.",
      );
    }
  }
}
