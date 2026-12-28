import { type AiModel, type AiModelsResponse, type AiPlatform } from "@vie/contracts";

// Made-up answers for the tests of every page that shows the saved AIs.

/** The first of the two that come with VIE. Its model is in memory. */
export const LOCAL: AiModel = {
  id: "0199a000-0000-7000-8000-0000000000c1",
  platform: "local",
  platform_name: "Local AI – Fast",
  ai: "local",
  model: "LFM3-VL-2B-Q4",
  model_name: "LFM3-VL 2B Q4",
  note: "Quicker.",
  address: null,
  has_key: false,
  is_active: true,
  available: true,
  unavailable_reason: null,
  needs_loading: false,
};

export const CAREFUL: AiModel = {
  ...LOCAL,
  id: "0199a000-0000-7000-8000-0000000000c3",
  platform_name: "Local AI – Careful",
  model: "LFM3-VL-2B-Q8",
  model_name: "LFM3-VL 2B Q8",
  note: "A little slower. Fewer mistakes about damage.",
  is_active: false,
  needs_loading: true,
};

export const GROQ: AiModel = {
  ...LOCAL,
  id: "0199a000-0000-7000-8000-0000000000c2",
  platform: "groq",
  platform_name: "Groq",
  ai: "online",
  model: "qwen/qwen3.8-27b",
  model_name: "qwen/qwen3.8-27b",
  note: null,
  has_key: true,
  is_active: false,
};

const platform = (changes: Partial<AiPlatform>): AiPlatform => ({
  id: "groq",
  name: "Groq",
  ai: "online",
  needs_key: true,
  needs_address: false,
  suggested_model: null,
  key_page: null,
  ...changes,
});

export const PLATFORMS: AiPlatform[] = [
  platform({ suggested_model: GROQ.model, key_page: "https://console.groq.com/keys" }),
  platform({ id: "ollama", name: "Ollama", ai: "local", needs_key: false }),
  platform({ id: "other", name: "Other", needs_address: true }),
];

export const savedAis = (...items: AiModel[]): AiModelsResponse => ({
  items,
  platforms: PLATFORMS,
});

export const notReady = (ai: AiModel, reason: AiModel["unavailable_reason"]): AiModel => ({
  ...ai,
  available: reason === null,
  unavailable_reason: reason,
});
