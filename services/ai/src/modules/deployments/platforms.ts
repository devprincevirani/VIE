import type { AiChoice, AiPlatform } from "@vie/contracts";
import type { AiOptions } from "../../infrastructure/index.js";

/** The AIs that come with VIE. */
export const LOCAL = "local";

/**
 * The names in infrastructure/docker/local-ai/models.ini. Two sizes of one model, in the order in
 * which people see them.
 */
const FAST = "LFM3-VL-2B-Q4";
const CAREFUL = "LFM3-VL-2B-Q8";
export const LOCAL_MODELS = [FAST, CAREFUL];
/** In use until a person chooses another AI. */
export const FIRST_MODEL = CAREFUL;

/** Per million tokens, in millionths of a dollar. null means not known. */
interface KnownModel {
  name: string;
  /** For the card, when the name of the platform is not enough. */
  title?: string;
  /** What a person should know before choosing it. */
  note?: string;
  license?: string;
  inputPriceMicros: number;
  outputPriceMicros: number;
}

/** Where a model runs, and how to talk to it. */
export interface Platform {
  id: string;
  /** null when the name of the address is the best name. */
  name: string | null;
  ai: AiChoice;
  format: "openai" | "gemini";
  /** null when a person gives the address. */
  url: string | null;
  needsKey: boolean;
  keyPage: string | null;
  suggestedModel: string | null;
  /** The longest answer. */
  maxTokens?: number;
  /** Fields that only this platform needs in a request with the OpenAI format. */
  extraFields?: Record<string, unknown>;
  /** Names of models that a person cannot choose, and why. */
  refused?: { names: RegExp; reason: string };
  /** For all workers together. */
  requestsPerMinute: number | null;
  /** For one worker. */
  maxRunningCalls: number;
  knownModels: Partial<Record<string, KnownModel>>;
}

/** An answer with thinking is slower, costs more, and gives no better boxes. */
const NO_THINKING = { reasoning_effort: "none" };

const localModel = {
  license: "LFM Open License v1.0",
  inputPriceMicros: 0,
  outputPriceMicros: 0,
};

const online = {
  ai: "online",
  format: "openai",
  needsKey: true,
  requestsPerMinute: 10,
  maxRunningCalls: 4,
  knownModels: {},
} as const;

/**
 * Every platform that VIE can use. Another one with the OpenAI format is one more entry here, and
 * the pages show it by themselves.
 */
export function createPlatforms(options: AiOptions): Platform[] {
  const { LOCAL_AI_URL, OLLAMA_URL, platformUrls = {} } = options;
  const platforms: Platform[] = [
    {
      id: LOCAL,
      name: "Local AI",
      ai: "local",
      format: "openai",
      url: LOCAL_AI_URL === undefined ? null : new URL("/v1", LOCAL_AI_URL).href,
      needsKey: false,
      keyPage: null,
      suggestedModel: null,
      // On a normal computer this already takes more than 3 minutes.
      maxTokens: 1_500,
      extraFields: {
        temperature: 0.1,
        top_k: 50,
        repeat_penalty: 1.1,
        chat_template_kwargs: { enable_thinking: false },
      },
      requestsPerMinute: null,
      maxRunningCalls: 1,
      knownModels: {
        [FAST]: {
          ...localModel,
          name: "LFM3-VL 2B Q4",
          title: "Local AI – Fast",
          note: "Quicker.",
        },
        [CAREFUL]: {
          ...localModel,
          name: "LFM3-VL 2B Q8",
          title: "Local AI – Careful",
          note: "A little slower. Fewer mistakes about damage.",
        },
      },
    },
    {
      ...online,
      id: "groq",
      name: "Groq",
      url: "https://api.groq.com/openai/v1",
      keyPage: "https://console.groq.com/keys",
      suggestedModel: "qwen/qwen3.8-27b",
      // The free limit is 8,000 tokens a minute, and Groq also counts the longest possible answer.
      maxTokens: 4_000,
      extraFields: NO_THINKING,
      knownModels: {
        "qwen/qwen3.8-27b": {
          name: "Qwen 3.8 27B",
          inputPriceMicros: 800_000,
          outputPriceMicros: 4_000_000,
        },
      },
    },
    {
      ...online,
      id: "gemini",
      name: "Google Gemini",
      format: "gemini",
      url: "https://generativelanguage.googleapis.com",
      keyPage: "https://aistudio.google.com/apikey",
      suggestedModel: "gemini-3.5-flash-lite",
      knownModels: {
        "gemini-3.5-flash-lite": {
          name: "Gemini 3.5 Flash-Lite",
          license: "Gemini API Additional Terms of Service",
          inputPriceMicros: 300_000,
          outputPriceMicros: 2_500_000,
        },
      },
    },
    {
      ...online,
      id: "openai",
      name: "OpenAI",
      url: "https://api.openai.com/v1",
      keyPage: "https://platform.openai.com/api-keys",
      suggestedModel: "gpt-6-luna",
    },
    {
      id: "ollama",
      name: "Ollama",
      ai: "local",
      format: "openai",
      url: new URL("/v1", OLLAMA_URL).href,
      needsKey: false,
      keyPage: null,
      suggestedModel: null,
      extraFields: NO_THINKING,
      refused: {
        names: /cloud$/i,
        reason: "This model runs on Ollama's servers, not on this computer. Choose another one.",
      },
      requestsPerMinute: null,
      maxRunningCalls: 1,
      knownModels: {},
    },
    {
      ...online,
      id: "other",
      name: null,
      url: null,
      keyPage: null,
      suggestedModel: null,
    },
  ];
  return (
    platforms
      // A server without the local AI is not the computer of a person, so it has no Ollama either.
      .filter(({ ai }) => ai === "online" || LOCAL_AI_URL !== undefined)
      .map((platform) => ({ ...platform, url: platformUrls[platform.id] ?? platform.url }))
  );
}

/** What a person can add. */
export function describePlatforms(platforms: Platform[]): AiPlatform[] {
  return platforms
    .filter(({ id }) => id !== LOCAL)
    .map((platform) => ({
      id: platform.id,
      name: platform.name ?? "Another platform with the OpenAI format",
      ai: platform.ai,
      needs_key: platform.needsKey,
      needs_address: platform.url === null,
      suggested_model: platform.suggestedModel,
      key_page: platform.keyPage,
    }));
}
