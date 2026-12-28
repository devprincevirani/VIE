import { type AnswerShape, boxSchema, type FoundObject } from "@vie/contracts";
import { isGroup } from "./order-answer.js";

const MAX_LABEL_LENGTH = 100;

type Description = Pick<FoundObject, "label" | "attributes">;

/**
 * Every box in an answer, as an object. So the photo, the list and the colors work for each
 * template, whatever its fields are called.
 */
export function findObjects(shape: AnswerShape, data: unknown): FoundObject[] {
  // Only a list of boxes without any field keeps this label.
  return objectsIn(shape, data, { label: "object", attributes: {} });
}

function objectsIn(shape: AnswerShape, value: unknown, description: Description): FoundObject[] {
  if (shape.kind === "box") {
    const box = boxSchema.safeParse(value);
    return box.success ? [{ ...description, box: box.data, confidence: null }] : [];
  }
  if (shape.kind === "list" && Array.isArray(value)) {
    return value.flatMap((item: unknown) => objectsIn(shape.item, item, description));
  }
  if (shape.kind !== "group" || !isGroup(value)) return [];

  const facts = shape.fields.flatMap(({ name, shape: { kind } }) => {
    const text = textOf(value[name]);
    return text ? [{ name, text, canBeLabel: kind === "text" || kind === "choice" }] : [];
  });
  const title = facts.find(({ canBeLabel }) => canBeLabel);
  const attributes = Object.fromEntries(
    facts.filter((fact) => fact !== title).map(({ name, text }) => [name, text]),
  );
  return shape.fields.flatMap((field) =>
    objectsIn(field.shape, value[field.name], {
      label: shorten(title?.text ?? field.name),
      attributes,
    }),
  );
}

/** Empty for null, a box, a list and a group. */
function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  return typeof value === "number" || typeof value === "boolean" ? String(value) : "";
}

/** Counts whole characters, because PostgreSQL refuses half an emoji. */
const shorten = (label: string): string => Array.from(label).slice(0, MAX_LABEL_LENGTH).join("");
