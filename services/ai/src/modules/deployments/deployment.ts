import type { AiChoice, TaskDefinition } from "@vie/contracts";
import {
  GeminiAdapter,
  OpenAiCompatibleAdapter,
  type VisionModelAdapter,
} from "../../adapters/index.js";
import type { AiOptions } from "../../infrastructure/index.js";

/** One place where a model runs. */
export interface Deployment {
  name: string;
  ai: AiChoice;
  model: { provider: string; name: string; license: string };
  tasks: TaskDefinition["type"][];
  modelIdentifier: string;
  hosting: "local" | "provider";
  endpoint: string | null;
  /** Name of the setting with the key, never the key. */
  credentialRef: string | null;
  /** Off for a provider until its data terms are checked. */
  customerPhotosAllowed: boolean;
  /** Millionths of a dollar for a million tokens. null means not known. */
  inputPriceMicros: number | null;
  outputPriceMicros: number | null;
  /** For all workers together. */
  requestsPerMinute: number | null;
  /** For one worker. */
  maxRunningCalls: number;
  adapter: VisionModelAdapter;
}

/** Another model works too. It shows its own name, and its license or price is not known. */
const KNOWN_LOCAL_MODELS: Partial<Record<string, Deployment["model"]>> = {
  "LFM3-VL-2B": { provider: "Liquid AI", name: "LFM3-VL 2B", license: "LFM Open License v1.0" },
};
const KNOWN_GEMINI_MODELS: Partial<
  Record<string, Pick<Deployment, "inputPriceMicros" | "outputPriceMicros"> & { name: string }>
> = {
  "gemini-3.5-flash-lite": {
    name: "Gemini 3.5 Flash-Lite",
    inputPriceMicros: 300_000,
    outputPriceMicros: 2_500_000,
  },
};

/** The one place that chooses an adapter for a deployment. The first one is the default. */
export function createDeployments(options: AiOptions): Deployment[] {
  const { LOCAL_AI_URL, LOCAL_AI_MODEL, GEMINI_API_KEY, GEMINI_MODEL, geminiUrl } = options;
  const gemini = KNOWN_GEMINI_MODELS[GEMINI_MODEL];
  return [
    {
      name: "local",
      ai: "local",
      model: KNOWN_LOCAL_MODELS[LOCAL_AI_MODEL] ?? {
        provider: "unknown",
        name: LOCAL_AI_MODEL,
        license: "unknown",
      },
      tasks: ["detect"],
      modelIdentifier: LOCAL_AI_MODEL,
      hosting: "local",
      endpoint: LOCAL_AI_URL,
      credentialRef: null,
      customerPhotosAllowed: true,
      inputPriceMicros: 0,
      outputPriceMicros: 0,
      requestsPerMinute: null,
      maxRunningCalls: 1,
      adapter: new OpenAiCompatibleAdapter({ url: LOCAL_AI_URL, model: LOCAL_AI_MODEL }),
    },
    {
      name: "gemini",
      ai: "online",
      model: {
        provider: "Google",
        name: gemini?.name ?? GEMINI_MODEL,
        license: "Gemini API Additional Terms of Service",
      },
      tasks: ["detect"],
      modelIdentifier: GEMINI_MODEL,
      hosting: "provider",
      endpoint: null,
      credentialRef: "GEMINI_API_KEY",
      customerPhotosAllowed: false,
      inputPriceMicros: gemini?.inputPriceMicros ?? null,
      outputPriceMicros: gemini?.outputPriceMicros ?? null,
      requestsPerMinute: 10,
      maxRunningCalls: 4,
      adapter: new GeminiAdapter({ apiKey: GEMINI_API_KEY, model: GEMINI_MODEL, url: geminiUrl }),
    },
  ];
}
