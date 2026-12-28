import { describe, expect, it } from "vitest";
import {
  type AnswerShape,
  answerDataSchema,
  answerSchema,
  changeRecognitionProfileRequestSchema,
  countFields,
  createRecognitionProfileRequestSchema,
  MAX_ANSWER_FIELDS,
  problemSchema,
  rollbackRequestSchema,
  statusResponseSchema,
  taskOutputSchema,
} from "./index.js";

const status = {
  status: "degraded",
  checked_at: "2026-12-26T10:00:00.000Z",
  request_id: "req-1",
  checks: [
    { name: "database", status: "working", latency_ms: 3.2 },
    { name: "redis", status: "unavailable", latency_ms: null },
  ],
};

const problem = {
  type: "about:blank",
  title: "Not found",
  status: 404,
  code: "not_found",
  detail: "There is nothing at this address.",
  request_id: "req-1",
};

describe("status contract", () => {
  it("accepts a valid answer", () => {
    expect(statusResponseSchema.parse(status)).toEqual(status);
  });

  it.each([
    ["an unknown state", { ...status, status: "fine" }],
    ["a missing request ID", { ...status, request_id: "" }],
    ["a time that is not a date", { ...status, checked_at: "yesterday" }],
    ["an unknown dependency", { ...status, checks: [{ ...status.checks[0], name: "disk" }] }],
  ])("rejects %s", (_name, value) => {
    expect(statusResponseSchema.safeParse(value).success).toBe(false);
  });
});

describe("problem contract", () => {
  it("accepts an error with and without field errors", () => {
    expect(problemSchema.safeParse(problem).success).toBe(true);
    const withFields = { ...problem, errors: [{ path: "name", message: "Required" }] };
    expect(problemSchema.safeParse(withFields).success).toBe(true);
  });

  it("rejects a success status and an unknown code", () => {
    expect(problemSchema.safeParse({ ...problem, status: 200 }).success).toBe(false);
    expect(problemSchema.safeParse({ ...problem, code: "oops" }).success).toBe(false);
  });
});

const text: AnswerShape = { kind: "text", hint: "" };
const list = (item: AnswerShape): AnswerShape => ({ kind: "list", hint: "", item });
const group = (...fields: [name: string, shape: AnswerShape][]): AnswerShape => ({
  kind: "group",
  hint: "",
  fields: fields.map(([name, shape]) => ({ name, shape })),
});
const choice = (...choices: string[]): AnswerShape => ({ kind: "choice", hint: "", choices });
const numbered = (count: number): AnswerShape =>
  group(...Array.from({ length: count }, (_, index): [string, AnswerShape] => [`f${index}`, text]));
/** A group, with a list, with a group, and so on. The last level is a text. */
const deep = (levels: number): AnswerShape => {
  if (levels === 1) return text;
  return levels % 2 === 0 ? group(["a", deep(levels - 1)]) : list(deep(levels - 1));
};
const problemsOf = (answer: unknown): string[] =>
  answerSchema.safeParse(answer).error?.issues.map(({ message }) => message) ?? [];

describe("answer contract", () => {
  const car = group(
    ["vehicleType", { kind: "choice", hint: "", choices: ["car", "Pick-up truck"] }],
    ["Schäden am Auto", list(group(["part", text], ["place", { kind: "box", hint: "" }]))],
    ["constructor", { kind: "yes_no", hint: "Is it new?" }],
  );

  it("accepts a group or a list, and keeps the names as written", () => {
    expect(answerSchema.parse(car)).toEqual(car);
    expect(answerSchema.parse(list(text))).toEqual(list(text));
    expect(countFields(car)).toBe(5);
  });

  it("accepts exactly as much as the limits allow", () => {
    expect(problemsOf(deep(6))).toEqual([]);
    expect(problemsOf(numbered(MAX_ANSWER_FIELDS))).toEqual([]);
    expect(problemsOf(group(["x".repeat(64), { kind: "text", hint: "x".repeat(300) }]))).toEqual(
      [],
    );
  });

  it.each([
    ["only a text", text, "The answer must be an object or a list."],
    ["only a choice", choice("a"), "The answer must be an object or a list."],
    ["two equal names", group(["a", text], ["a", text]), "Two fields have the same name."],
    ["the name __proto__", group(["__proto__", text]), "VIE cannot use this name for a field."],
    ["no name", group(["", text]), "A field needs a name."],
    [
      "spaces around a name",
      group([" a", text]),
      "Remove the spaces around the name of the field.",
    ],
    [
      "a new line in a name",
      group(["a\nb", text]),
      "The name of a field has a quote, a backslash or an invisible character. Type it again.",
    ],
    [
      "a long name",
      group(["x".repeat(65), text]),
      "Use at most 64 characters for the name of a field.",
    ],
    [
      "a long hint",
      group(["a", { kind: "number", hint: "x".repeat(301) }]),
      "Use at most 300 characters to explain a field.",
    ],
    ["a group without fields", group(), "The answer has a part without fields."],
    ["the same choice twice", list(choice("a", " a ")), "A choice is there twice."],
    ["an empty choice", list(choice(" ")), "A choice is empty."],
    [
      "61 fields in two groups",
      group(["a", numbered(30)], ["b", numbered(29)]),
      "Use at most 60 fields.",
    ],
  ])("rejects %s and says why", (_name, answer, reason) => {
    expect(problemsOf(answer)).toContain(reason);
  });

  it("rejects 61 fields in one group, a level too deep, an unknown kind and 51 choices", () => {
    const many = choice(...Array.from({ length: 51 }, (_, index) => `c${index}`));
    for (const answer of [
      numbered(MAX_ANSWER_FIELDS + 1),
      deep(8),
      list(deep(6)),
      group(["a", { kind: "date", hint: "" } as unknown as AnswerShape]),
      list(many),
      list(choice()),
    ]) {
      expect(answerSchema.safeParse(answer).success).toBe(false);
    }
  });

  it("takes an object or a list as the data", () => {
    const data = { vehicleType: null, damages: [] };
    expect(taskOutputSchema.parse({ type: "extract", data })).toEqual({ type: "extract", data });
    expect(answerDataSchema.parse([])).toEqual([]);
    expect(answerDataSchema.safeParse("a van").success).toBe(false);
    expect(answerDataSchema.safeParse(null).success).toBe(false);
  });
});

describe("template contract", () => {
  const task = { type: "extract", instructions: "Describe the car.", answer: group(["a", text]) };

  it("removes spaces around the name, and needs no description", () => {
    expect(createRecognitionProfileRequestSchema.parse({ name: " Car ", task })).toEqual({
      name: "Car",
      description: "",
      task,
    });
  });

  it.each([
    ["no name", { name: " ", task }],
    ["a long name", { name: "x".repeat(61), task }],
    ["a long description", { name: "Car", description: "x".repeat(201), task }],
    ["no instructions", { name: "Car", task: { ...task, instructions: " " } }],
    ["long instructions", { name: "Car", task: { ...task, instructions: "x".repeat(4_001) } }],
    ["the task of the built-in template", { name: "Car", task: { ...task, type: "detect" } }],
    ["no task", { name: "Car" }],
  ])("rejects a new one with %s", (_name, value) => {
    expect(createRecognitionProfileRequestSchema.safeParse(value).success).toBe(false);
  });

  it("changes only what is in the request", () => {
    expect(changeRecognitionProfileRequestSchema.parse({ name: "Van" })).toEqual({ name: "Van" });
    expect(changeRecognitionProfileRequestSchema.safeParse({ name: "" }).success).toBe(false);
  });

  it("goes back only to a real version number", () => {
    expect(rollbackRequestSchema.safeParse({ version: 1 }).success).toBe(true);
    for (const version of [0, 1.5, "1"]) {
      expect(rollbackRequestSchema.safeParse({ version }).success).toBe(false);
    }
  });
});
