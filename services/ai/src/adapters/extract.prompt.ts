import type { AnswerField, AnswerShape, ExtractDefinition } from "@vie/contracts";
import { strictObject } from "./openai-compatible.prompt.js";

/** "small" is the model that comes with VIE. It needs few words, and has little room for them. */
export type ModelStyle = "small" | "large" | "gemini";

type Group = Extract<AnswerShape, { kind: "group" }>;

/** Stop a small model that repeats itself. */
const MAX_ITEMS = 30;
const MAX_TEXT = 300;

/** Platforms accept only an object as the whole answer, so a list goes inside one. */
const toRoot = (answer: AnswerShape): Group =>
  answer.kind === "group"
    ? answer
    : { kind: "group", hint: "", fields: [{ name: "items", shape: answer }] };

/** The person's own words come first. The format comes last, because models follow the end best. */
export function createExtractPrompt(
  { instructions, answer }: ExtractDefinition,
  style: ModelStyle,
): string {
  const root = toRoot(answer);
  const corners = style === "gemini" ? "[ymin, xmin, ymax, xmax]" : "[xmin, ymin, xmax, ymax]";
  return [
    instructions,
    "",
    ...(style === "small" ? describeShortly(root) : describeFully(root, corners)),
    // Some models get no schema, because their platform refuses it.
    `Answer only with JSON in this format: ${writeFormat(root, corners)}`,
  ].join("\n");
}

function describeShortly(root: Group): string[] {
  const kinds = findKinds(root);
  const rules = ["Use null for what the photo does not show. Do not guess."];
  if (kinds.has("list")) rules.push("Give one list item for each separate thing, or [] for none.");
  if (kinds.has("box")) rules.push("Coordinates are 0 to 1000.");
  const fields = listFields(root).flatMap(({ path, shape }) => {
    const inner = innermost(shape);
    // The format already shows the other kinds.
    const about = [inner.kind === "choice" ? nameKind(inner) : "", readHints(shape)];
    const text = about.filter(Boolean).join(". ");
    return text ? [`${path.join(" > ")}: ${text}`] : [];
  });
  return [...writeHint(root), ...fields, rules.join(" ")];
}

function describeFully(root: Group, corners: string): string[] {
  const kinds = findKinds(root);
  const fields = listFields(root).map(({ path, shape }) => {
    const indent = "  ".repeat(path.length - 1);
    const about = [nameKind(shape), readHints(shape)].filter(Boolean).join(". ");
    return `${indent}- ${JSON.stringify(path.at(-1))}: ${about}`;
  });
  const rules = ["Use null for a value that the photo does not show. Never guess."];
  if (kinds.has("list")) {
    rules.push(
      "A list has one item for each separate thing. Use an empty list when there is nothing to list.",
    );
  }
  if (kinds.has("choice")) rules.push("Copy a choice exactly as it is written here.");
  if (kinds.has("box")) {
    rules.push(
      `A box is ${corners}, with whole numbers from 0 to 1000 for the whole width and height of the photo. It fits tightly around the visible part.`,
    );
  }
  return [...writeHint(root), "The answer has these fields:", ...fields, "", ...rules];
}

const writeHint = (root: Group): string[] => {
  const hint = readHints(root);
  return hint ? [`About the answer: ${hint}`] : [];
};

/** Every field with the names that lead to it, because two groups can have the same names. */
const listFields = (group: Group, path: string[] = []): { path: string[]; shape: AnswerShape }[] =>
  group.fields.flatMap(({ name, shape }) => {
    const here = [...path, name];
    const inner = innermost(shape);
    return [{ path: here, shape }, ...(inner.kind === "group" ? listFields(inner, here) : [])];
  });

/** What is in a list, also when that is a list again. */
const innermost = (shape: AnswerShape): AnswerShape =>
  shape.kind === "list" ? innermost(shape.item) : shape;

const findKinds = (root: Group): Set<AnswerShape["kind"]> =>
  new Set(listFields(root).flatMap(({ shape }) => [shape.kind, innermost(shape).kind]));

/** The hint of a list and of its items. On one line, because each field has one line. */
const readHints = (shape: AnswerShape): string =>
  [shape.hint.trim().replace(/\s+/g, " "), shape.kind === "list" ? readHints(shape.item) : ""]
    .filter(Boolean)
    .join("; ");

function nameKind(shape: AnswerShape): string {
  switch (shape.kind) {
    case "text":
      return "text";
    case "number":
      return "a number";
    case "yes_no":
      return "true or false";
    case "box":
      return "a box";
    case "choice":
      return `one of ${shape.choices.map((choice) => JSON.stringify(choice)).join(", ")}`;
    case "list":
      return `a list, and each item is ${nameKind(shape.item)}`;
    case "group":
      return "an object";
  }
}

/** The words without quotes cannot be copied as an answer by mistake. */
function writeFormat(shape: AnswerShape, corners: string): string {
  switch (shape.kind) {
    case "text":
    case "choice":
      return '"..."';
    case "number":
      return "number";
    case "yes_no":
      return "true or false";
    case "box":
      return corners;
    case "list":
      return `[${writeFormat(shape.item, corners)}]`;
    case "group": {
      const write = ({ name, shape: inner }: AnswerField) =>
        `${JSON.stringify(name)}: ${writeFormat(inner, corners)}`;
      return `{${shape.fields.map(write).join(", ")}}`;
    }
  }
}

/**
 * The JSON Schema that the answer must follow. It has no hints, because not every platform shows
 * the schema to the model.
 */
export const createExtractSchema = (answer: AnswerShape, style: ModelStyle): object =>
  toSchema(toRoot(answer), style, false);

/** A field can be null. An item of a list cannot, because the model can leave it out. */
function toSchema(shape: AnswerShape, style: ModelStyle, canBeNull: boolean): object {
  const isSmall = style === "small";
  const type = (name: string) => (canBeNull ? [name, "null"] : name);
  switch (shape.kind) {
    case "text":
      return { type: type("string"), ...(isSmall && { maxLength: MAX_TEXT }) };
    case "number":
      return { type: type("number") };
    case "yes_no":
      return { type: type("boolean") };
    case "box":
      return {
        type: type("array"),
        items: { type: "integer", ...(isSmall && { minimum: 0, maximum: 1_000 }) },
        minItems: 4,
        maxItems: 4,
      };
    case "choice": {
      const choices = { type: "string", enum: shape.choices };
      // Platforms do not agree on how null goes into an enum, but all of them know anyOf.
      return canBeNull ? { anyOf: [choices, { type: "null" }] } : choices;
    }
    case "list":
      return {
        type: "array",
        items: toSchema(shape.item, style, false),
        ...(isSmall && { maxItems: MAX_ITEMS }),
      };
    case "group":
      // Without null, because its own fields can be null.
      return strictObject(
        Object.fromEntries(
          shape.fields.map(({ name, shape: inner }) => [name, toSchema(inner, style, true)]),
        ),
      );
  }
}
