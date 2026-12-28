import { z } from "zod";

/** How deep an answer can go, such as: group, list, group, list, group, text. */
const MAX_LEVELS = 6;
export const MAX_ANSWER_FIELDS = 60;

/** What the answer to one question looks like. A person designs it, so names stay as written. */
export type AnswerShape =
  | {
      /** "box" is a place on the photo. */
      kind: "text" | "number" | "yes_no" | "box";
      /** Tells the model what belongs here. Can be empty. */
      hint: string;
    }
  | { kind: "choice"; hint: string; choices: string[] }
  | { kind: "list"; hint: string; item: AnswerShape }
  | { kind: "group"; hint: string; fields: AnswerField[] };
export interface AnswerField {
  name: string;
  shape: AnswerShape;
}

const hint = z.string().max(300, "Use at most 300 characters to explain a field.");
/** Any language and any style, such as "vehicleType" or "Vehicle type". */
const fieldName = z
  .string()
  .min(1, "A field needs a name.")
  .max(64, "Use at most 64 characters for the name of a field.")
  // Persian and Hindi words can need the two invisible characters at the end.
  .regex(
    /^(?:[^\p{C}"\\]|\u200c|\u200d)+$/u,
    "The name of a field has a quote, a backslash or an invisible character. Type it again.",
  )
  .refine((name) => name.trim() === name, "Remove the spaces around the name of the field.")
  .refine((name) => name !== "__proto__", "VIE cannot use this name for a field.")
  // JavaScript puts such names first, so the fields would lose their order.
  .refine((name) => !/^\d+$/.test(name), "The name of a field needs more than digits.");
const choice = z
  .string()
  .trim()
  .min(1, "A choice is empty.")
  .max(100, "Use at most 100 characters for a choice.");

/** Not a recursive schema, so nobody can send one that is endlessly deep. */
function shapeWithin(levels: number): z.ZodType<AnswerShape> {
  const simple = z.object({ kind: z.enum(["text", "number", "yes_no", "box"]), hint });
  const choices = z.object({
    kind: z.literal("choice"),
    hint,
    choices: z
      .array(choice)
      .min(1, "Write at least one choice.")
      .max(50, "Use at most 50 choices for a field.")
      .refine((all) => new Set(all).size === all.length, "A choice is there twice."),
  });
  if (levels === 1) {
    return z.discriminatedUnion("kind", [simple, choices], {
      error: `Use at most ${MAX_LEVELS} levels of groups and lists.`,
    });
  }
  const inner = shapeWithin(levels - 1);
  return z.discriminatedUnion("kind", [
    simple,
    choices,
    z.object({ kind: z.literal("list"), hint, item: inner }),
    z.object({
      kind: z.literal("group"),
      hint,
      fields: z
        .array(z.object({ name: fieldName, shape: inner }))
        .min(1, "The answer has a part without fields.")
        .max(MAX_ANSWER_FIELDS, `Use at most ${MAX_ANSWER_FIELDS} fields.`)
        .refine(
          (fields) => new Set(fields.map(({ name }) => name)).size === fields.length,
          "Two fields have the same name.",
        ),
    }),
  ]);
}

export function countFields(shape: AnswerShape): number {
  if (shape.kind === "list") return countFields(shape.item);
  if (shape.kind !== "group") return 0;
  return shape.fields.reduce((sum, field) => sum + 1 + countFields(field.shape), 0);
}

/** The whole answer: a group of fields, or a list. */
export const answerSchema = shapeWithin(MAX_LEVELS)
  .refine(
    ({ kind }) => kind === "group" || kind === "list",
    "The answer must be an object or a list.",
  )
  .refine(
    (shape) => countFields(shape) <= MAX_ANSWER_FIELDS,
    `Use at most ${MAX_ANSWER_FIELDS} fields.`,
  );

/**
 * An answer in the shape that a person designed. Every field is there. It is null when the photo
 * does not show it, and an empty list when there is nothing to list. A box is a Box.
 */
export const answerDataSchema = z.union([z.record(z.string(), z.unknown()), z.array(z.unknown())]);
export type AnswerData = z.infer<typeof answerDataSchema>;
