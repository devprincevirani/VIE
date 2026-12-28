import type { AnswerShape } from "@vie/contracts";

export const isGroup = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Puts the fields in the order that the person designed. PostgreSQL does not keep the order of the
 * keys in a saved answer.
 */
export function orderAnswer(shape: AnswerShape, value: unknown): unknown {
  if (shape.kind === "list" && Array.isArray(value)) {
    return value.map((item: unknown) => orderAnswer(shape.item, item));
  }
  if (shape.kind === "group" && isGroup(value)) {
    return Object.fromEntries(
      shape.fields.map((field) => [field.name, orderAnswer(field.shape, value[field.name])]),
    );
  }
  return value;
}
