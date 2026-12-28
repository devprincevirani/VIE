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
  /** What the platform calls the model. */
  modelIdentifier: string;
  /** For people. */
  modelName: string;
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
  return {
    id: row.id,
    platform,
    modelIdentifier,
    modelName: platform.knownModels[modelIdentifier]?.name ?? modelIdentifier,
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
  const problem = await deployment.adapter.findProblem();
  return {
    id: deployment.id,
    platform: platform.id,
    platform_name: nameOf(platform, address),
    ai: platform.ai,
    model: deployment.modelIdentifier,
    model_name: deployment.modelName,
    address,
    has_key: deployment.hasKey,
    is_active: deployment.isActive,
    available: problem === null,
    unavailable_reason: problem,
  };
}

/** Such as "Groq", or "openrouter.ai" for an address of the person. */
export const nameOf = ({ name, id }: Platform, address: string | null): string =>
  name ?? URL.parse(address ?? "")?.hostname ?? id;
