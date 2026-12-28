import type { AnswerShape } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import {
  type Answer,
  changeView,
  problemsIn,
  readAnswer,
  startAnswer,
  toDraft,
  toShape,
  withKind,
} from "./answer-draft";

const text = (hint = ""): AnswerShape => ({ kind: "text", hint });
const choice = (...choices: string[]): AnswerShape => ({ kind: "choice", hint: "", choices });
const list = (item: AnswerShape, hint = ""): AnswerShape => ({ kind: "list", hint, item });
const group = (fields: Record<string, AnswerShape>, hint = ""): AnswerShape => ({
  kind: "group",
  hint,
  fields: Object.entries(fields).map(([name, shape]) => ({ name, shape })),
});

const open = (answer: Answer, view: Answer["view"]): Answer => {
  const next = changeView(answer, view);
  if (next.problem !== null) throw new Error(next.problem);
  return next.answer;
};
const typeJson = (answer: Answer, json: string): Answer => ({ ...answer, json, isInStep: false });

describe("changing the view", () => {
  // JSON has no place for the hints of "parts" and of the whole answer.
  const shape = group(
    {
      parts: list(
        group({ state: choice("good", "yes, a bit", '"new"'), where: text("a, b") }),
        "all",
      ),
      tags: list(list(text("a word"))),
    },
    "about a car",
  );

  it("keeps everything", () => {
    const start = startAnswer(shape);
    expect(readAnswer(start).shape).toEqual(shape);
    const json = open(start, "json");
    expect(readAnswer(json).shape).toEqual(shape);
    const more = typeJson(json, json.json.replace('"tags"', '"words"'));
    const fields = open(more, "fields");
    expect(readAnswer(fields).shape).toMatchObject({
      hint: "about a car",
      fields: [{ name: "parts", shape: { hint: "all" } }, { name: "words" }],
    });
    // The person finds their own JSON again.
    expect(open(fields, "json").json).toBe(more.json);
  });

  it("does not give an old hint to a new example", () => {
    const other = typeJson(open(startAnswer(shape), "json"), '{"color": "text"}');
    expect(readAnswer(other).shape).toEqual(group({ color: text() }));
  });

  it("waits for good JSON, but always goes back to fields that are not finished", () => {
    const json = open(startAnswer(shape), "json");
    expect(changeView(typeJson(json, '{"a": 1'), "fields").problem).toMatch(/closing }/);
    const draft = toDraft(group({ "": text(), state: choice() }));
    const unfinished = open({ ...startAnswer(shape), draft, isInStep: false }, "json");
    expect(open(unfinished, "fields").draft).toBe(draft);
  });
});

it("reads choices as a person types them", () => {
  const read = (choices: string) => toShape({ ...toDraft(choice()), choices });
  expect(read(" low,high , ,")).toEqual(choice("low", "high"));
  expect(read('"a, ""b""" , 5" pipe')).toEqual(choice('a, "b"', '5" pipe'));
});

it("keeps the inner fields when a person tries another kind", () => {
  const start = toDraft(group({ color: text() }));
  const asList = withKind(withKind(start, "text"), "group");
  expect(toShape(asList)).toEqual(toShape(start));
  expect(toShape(withKind(start, "list"))).toEqual(list(group({ color: text() })));
  expect(toShape(withKind(withKind(start, "list"), "group"))).toEqual(toShape(start));
});

it("puts each message at the control that can solve it", () => {
  const shape = group({
    "": text(),
    a: choice(),
    b: choice("x", "x"),
    c: list(text("h".repeat(301))),
    d: group({}),
    e: list(list(list(list(list(text()))))),
  });
  expect(problemsIn(shape)).toEqual({
    "answer.fields.0.name": "A field needs a name.",
    "answer.fields.1.shape.choices": "Write at least one choice.",
    "answer.fields.2.shape.choices": "A choice is there twice.",
    "answer.fields.3.shape.hint": "Use at most 300 characters to explain a field.",
    "answer.fields.4.shape.fields": "The answer has a part without fields.",
    "answer.fields.5.shape.item.item.item.item.kind": "Use at most 6 levels of groups and lists.",
  });
  const fields = ["a", "b", "a"].map((name) => ({ name, shape: text() }));
  expect(problemsIn({ kind: "group", hint: "", fields })).toEqual({
    "answer.fields.2.name": "Two fields have the same name.",
  });
});
