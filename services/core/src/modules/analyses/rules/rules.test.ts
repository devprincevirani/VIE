import {
  analysisSchema,
  type AnalysisStatus,
  modelErrorTypeSchema,
  visionTaskSchema,
} from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { describeModelError, describeRejectedImage } from "./error-detail.js";
import { buildAnalysis, describeProfile, type StepOutcome } from "./result.js";
import { statusesBefore } from "./status.js";
import { buildStep } from "./step.js";

const imageId = "0199a3c1-2222-7aaa-8bbb-000000000002";
const executionId = "0199a3c3-3333-7aaa-8bbb-000000000003";
const profile = describeProfile({
  profileId: "0199a3c0-1111-7aaa-8bbb-000000000001",
  name: "Renovation",
  versionNumber: 3,
});

describe("statuses", () => {
  it.each<[AnalysisStatus, AnalysisStatus[]]>([
    ["queued", []],
    ["running", ["queued"]],
    ["completed", ["running"]],
    ["failed", ["queued", "running"]],
    ["cancelled", ["queued", "running"]],
  ])("%s can only follow %j, and never a finished one", (next, before) => {
    expect(statusesBefore(next)).toEqual(before);
  });
});

describe("a step", () => {
  const task = {
    type: "detect" as const,
    labels: [{ name: "a", description: "" }],
    attributes: [],
  };
  const definition = {
    key: "objects",
    task,
    time_limit_seconds: { local: 900, online: 180 },
  };
  const startedAt = new Date("2026-12-26T10:00:00.000Z");

  it.each([
    ["local", 900, "2026-12-26T16:15:00.000Z"],
    ["online", 180, "2026-12-26T16:03:00.000Z"],
  ] as const)("for the %s AI uses its own limits", (ai, timeLimitSeconds, deadline) => {
    const step = buildStep(definition, ai, imageId, startedAt);
    expect(step).toMatchObject({
      key: "objects",
      task: { ...task, image_id: imageId },
      timeLimitSeconds,
    });
    expect(step.deadlineAt.toISOString()).toBe(deadline);
  });
});

describe("a step of a template", () => {
  it("sends the instructions and the answer to the AI service", () => {
    const task = {
      type: "extract" as const,
      instructions: "Read the meter.",
      answer: {
        kind: "group" as const,
        hint: "",
        fields: [{ name: "Meter value", shape: { kind: "number" as const, hint: "" } }],
      },
    };
    const definition = { key: "answer", task, time_limit_seconds: { local: 900, online: 180 } };
    const step = buildStep(definition, "local", imageId, new Date());
    expect(visionTaskSchema.parse(step.task)).toEqual({ ...task, image_id: imageId });
  });
});

describe("the public answer", () => {
  const facts = {
    id: "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01",
    ai: "local" as const,
    aiName: "Local AI",
    images: [{ imageId }],
    createdAt: new Date("2026-12-26T10:00:00.000Z"),
    startedAt: null,
    finishedAt: null,
  };

  it("is complete before anything was found", () => {
    const answer = buildAnalysis({ ...facts, status: "queued" }, profile);
    expect(analysisSchema.parse(answer)).toEqual(answer);
    expect(answer).toMatchObject({
      status: "queued",
      ai: "local",
      ai_name: "Local AI",
      profile: { name: "Renovation", version: 3 },
      images: [{ id: imageId, objects: [] }],
      data: null,
      executions: [],
      error: null,
      started_at: null,
    });
  });

  it("points from each object to the photo and the model call", () => {
    const object = {
      id: "0199a3c4-4444-7aaa-8bbb-000000000004",
      label: "ceiling_fan",
      attributes: { condition: "good" },
      box: { x: 0.25, y: 0.12, width: 0.3, height: 0.28 },
      confidence: null,
    };
    const outcome: StepOutcome = {
      imageId,
      execution: {
        id: executionId,
        task: "detect",
        model: "some-model",
        revision: null,
        status: "completed",
        used_fallback: false,
        latency_ms: 1200,
      },
      objects: [object],
      data: { fans: 1 },
    };
    const answer = buildAnalysis({ ...facts, status: "completed" }, profile, [outcome]);
    expect(analysisSchema.parse(answer)).toEqual(answer);
    expect(answer.images[0]?.objects).toEqual([
      { ...object, outline: null, execution_id: executionId },
    ]);
    expect(answer.executions).toEqual([outcome.execution]);
    expect(answer.data).toEqual({ fans: 1 });
  });
});

describe("error texts", () => {
  it("name the AI that was used, unless the photo was the problem or the AI is gone", () => {
    const unnamed = ["image_unavailable", "image_deleted", "ai_deleted"] as const;
    for (const type of modelErrorTypeSchema.exclude(unnamed).options) {
      expect(describeModelError(type, "local", "Ollama")).toMatch(/Ollama .*\.$/);
      expect(describeModelError(type, "online", "Groq")).toMatch(/Groq .*\.$/);
    }
    for (const type of unnamed) {
      expect(describeModelError(type, "online", "Groq")).not.toContain("Groq");
    }
  });

  it("say what a person can do", () => {
    expect(describeModelError("rate_limited", "online", "Groq")).toBe(
      "Groq has reached its limit. Try again later or choose another AI.",
    );
    expect(describeModelError("invalid_credentials", "online", "Groq")).toBe(
      "The key for Groq is missing or wrong. An admin can change it on the page AI models.",
    );
    expect(describeModelError("unsupported_task", "online", "Groq")).toMatch(
      /cannot read photos .* Choose another model\.$/,
    );
    expect(describeModelError("ai_deleted", "online", "Groq")).toBe(
      "This AI was deleted. Choose another one and try again.",
    );
  });

  it("say why a photo cannot be used", () => {
    expect(describeRejectedImage("too_large")).toBe("The photo is larger than 20 MB.");
    expect(describeRejectedImage("too_many_pixels")).toContain("50 million pixels");
    expect(describeRejectedImage(null)).toBe("The photo no longer exists.");
  });
});
