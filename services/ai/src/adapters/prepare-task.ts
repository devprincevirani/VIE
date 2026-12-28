import type {
  DetectDefinition,
  ExtractDefinition,
  TaskDefinition,
  TaskOutput,
} from "@vie/contracts";
import { createExtractPrompt, createExtractSchema, type ModelStyle } from "./extract.prompt.js";
import { createGeminiPrompt, createGeminiSchema } from "./gemini.prompt.js";
import {
  createLocalPrompt,
  createLocalSchema,
  createPrompt,
  createSchema,
} from "./openai-compatible.prompt.js";
import { readAnswer } from "./read-answer.js";
import { type BoxOrder, readObjects } from "./read-objects.js";

/** What an adapter must know about a task, whatever its kind. */
export interface PreparedTask {
  /** Some platforms want a name for the schema. */
  name: string;
  prompt: string;
  /** The JSON Schema that the answer must follow. */
  schema: object;
  /** Returns null when the model's answer is not usable. */
  read: (text: string) => TaskOutput | null;
}

/** The only place that knows the kinds of tasks. A new kind is a new case here. */
export function prepareTask(task: TaskDefinition, style: ModelStyle): PreparedTask {
  switch (task.type) {
    case "detect":
      return prepareDetect(task, style);
    case "extract":
      return prepareExtract(task, style);
  }
}

/** Gemini learned to give y first. */
const orderOf = (style: ModelStyle): BoxOrder => (style === "gemini" ? "y-first" : "x-first");

/** Finding objects has its own words for each style, because they were tuned on real photos. */
const detectStyles = {
  small: { createPrompt: createLocalPrompt, createSchema: createLocalSchema },
  large: { createPrompt, createSchema },
  gemini: { createPrompt: createGeminiPrompt, createSchema: createGeminiSchema },
};

const prepareDetect = (task: DetectDefinition, style: ModelStyle): PreparedTask => ({
  name: "objects",
  prompt: detectStyles[style].createPrompt(task),
  schema: detectStyles[style].createSchema(task),
  read: (text) => {
    const objects = readObjects(text, task, orderOf(style));
    return objects && { type: "detect", objects };
  },
});

const prepareExtract = (task: ExtractDefinition, style: ModelStyle): PreparedTask => ({
  name: "answer",
  prompt: createExtractPrompt(task, style),
  schema: createExtractSchema(task.answer, style),
  read: (text) => {
    const data = readAnswer(text, task.answer, orderOf(style));
    return data && { type: "extract", data };
  },
});
