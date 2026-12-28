import type { AiModel } from "@vie/contracts";
import {
  GeminiAdapter,
  OpenAiCompatibleAdapter,
  type VisionModelAdapter,
} from "../../adapters/index.js";
import type { ModelDeployment } from "../../generated/prisma/client.js";
import { LOCAL, type Platform } from "./platforms.js";

/** A saved AI that is ready to use. */
export interface Deployment {
  id: string;
  platform: Platform;
  /** Steps of AIs with the same queue run one after another. */
  queue: string;
  /** Such as "Groq" or "Local AI – Fast". */
  title: string;
  /** What the platform calls the model. */
  modelIdentifier: string;
  /** For people. */
  modelName: string;
  note: string | null;
  /** Only for a platform where a person gives the address. */
  address: string | null;
  isActive: boolean;
  hasKey: boolean;
  /** Millionths of a dollar for a million tokens. null means not known. */
  inputPriceMicros: number | null;
  outputPriceMicros: number | null;
  /** For all workers together. */
  requestsPerMinute: number | null;
  /** For one worker. */
  maxRunningCalls: number;
  adapter: VisionModelAdapter;
}

/** The one place that chooses how to talk to a platform. */
export function createAdapter(
  platform: Platform,
  { address, model, key }: { address: string | null; model: string; key: string | null },
): VisionModelAdapter {
  const url = platform.url ?? address ?? "";
  if (platform.format === "gemini") return new GeminiAdapter({ apiKey: key, model, url });
  const { needsKey, maxTokens, extraFields } = platform;
  const server = platform.id === LOCAL ? "llama.cpp" : "other";
  return new OpenAiCompatibleAdapter({
    url,
    model,
    key,
    needsKey,
    server,
    maxTokens,
    extraFields,
  });
}

export function createDeployment(
  row: ModelDeployment,
  platform: Platform,
  key: string | null,
): Deployment {
  const { modelIdentifier, endpoint: address } = row;
  const known = platform.knownModels[modelIdentifier];
  return {
    id: row.id,
    platform,
    queue: row.id,
    title: known?.title ?? nameOf(platform, address),
    modelIdentifier,
    modelName: known?.name ?? modelIdentifier,
    note: known?.note ?? null,
    address,
    isActive: row.isActive,
    hasKey: key !== null,
    inputPriceMicros: row.inputPriceMicros,
    outputPriceMicros: row.outputPriceMicros,
    requestsPerMinute: row.requestsPerMinute,
    maxRunningCalls: row.maxRunningCalls,
    adapter: createAdapter(platform, { address, model: modelIdentifier, key }),
  };
}

/** What the other services and people may see. Never the key. */
export async function describeDeployment(deployment: Deployment): Promise<AiModel> {
  const { platform, address } = deployment;
  const { problem, loading } = await deployment.adapter.findState();
  return {
    id: deployment.id,
    platform: platform.id,
    platform_name: deployment.title,
    ai: platform.ai,
    model: deployment.modelIdentifier,
    model_name: deployment.modelName,
    note: deployment.note,
    address,
    has_key: deployment.hasKey,
    is_active: deployment.isActive,
    available: problem === null,
    unavailable_reason: problem,
    needs_loading: problem === null && loading !== "not_needed",
  };
}

/** Such as "Groq", or "openrouter.ai" for an address of the person. */
export const nameOf = ({ name, id }: Platform, address: string | null): string =>
  name ?? URL.parse(address ?? "")?.hostname ?? id;
