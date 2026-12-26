import { analysisSchema, type AnalysisStatus, modelErrorTypeSchema } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { describeModelError, describeRejectedImage } from "./error-detail.js";
import { buildAnalysis, type StepOutcome } from "./result.js";
import { statusesBefore } from "./status.js";
import { buildStep } from "./step.js";

const imageId = "0199a3c1-2222-7aaa-8bbb-000000000002";
const executionId = "0199a3c3-3333-7aaa-8bbb-000000000003";
const profile = { id: "0199a3c0-1111-7aaa-8bbb-000000000001", version: 3 };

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
    deployments: { local: "small", online: "large" },
    time_limit_seconds: { local: 900, online: 180 },
  };
  const startedAt = new Date("2026-12-26T10:00:00.000Z");

  it.each([
    ["local", "small", 900, "2026-12-26T16:15:00.000Z"],
    ["online", "large", 180, "2026-12-26T16:03:00.000Z"],
  ] as const)("for the %s AI uses its own limits", (ai, deployment, timeLimitSeconds, deadline) => {
    const step = buildStep(definition, ai, imageId, startedAt);
    expect(step).toMatchObject({
      key: "objects",
      deployment,
      task: { ...task, image_id: imageId },
      timeLimitSeconds,
    });
    expect(step.deadlineAt.toISOString()).toBe(deadline);
  });
});

describe("the public answer", () => {
  const facts = {
    id: "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01",
    ai: "local" as const,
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
      profile,
      images: [{ id: imageId, objects: [] }],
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
    };
    const answer = buildAnalysis({ ...facts, status: "completed" }, profile, [outcome]);
    expect(analysisSchema.parse(answer)).toEqual(answer);
    expect(answer.images[0]?.objects).toEqual([
      { ...object, outline: null, execution_id: executionId },
    ]);
    expect(answer.executions).toEqual([outcome.execution]);
  });
});

describe("error texts", () => {
  it("name the AI that was used, unless the photo was the problem", () => {
    for (const type of modelErrorTypeSchema.exclude(["image_unavailable", "image_deleted"])
      .options) {
      expect(describeModelError(type, "local")).toMatch(/^The local AI .*\.$/);
      expect(describeModelError(type, "online")).toMatch(/^The .*online AI .*\.$/);
    }
    expect(describeModelError("image_unavailable", "local")).not.toContain("AI");
  });

  it("say why a photo cannot be used", () => {
    expect(describeRejectedImage("too_large")).toBe("The photo is larger than 20 MB.");
    expect(describeRejectedImage("too_many_pixels")).toContain("50 million pixels");
    expect(describeRejectedImage(null)).toBe("The photo no longer exists.");
  });
});
