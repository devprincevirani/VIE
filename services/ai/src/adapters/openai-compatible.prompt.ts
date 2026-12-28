import type { AttributeDefinition, DetectDefinition } from "@vie/contracts";

/**
 * For the small local model. It gets the names without their descriptions: with them, it missed
 * large objects such as doors and cabinets, and reported damage in rooms without any.
 */
export function createLocalPrompt({ labels, attributes }: DetectDefinition): string {
  const example = ['"label": "..."', '"bbox_2d": [xmin, ymin, xmax, ymax]'];
  for (const { name } of attributes) example.push(`"${name}": "..."`);
  return [
    "Detect all objects in this photo that match these labels:",
    labels.map(({ name }) => name).join(", "),
    "Give one entry for each separate object that you can clearly see. Leave out labels that are not in the photo.",
    ...attributes.map(({ name, allowed_values }) => `${name}: ${allowed_values.join(", ")}.`),
    `Answer only with JSON in this format: [{${example.join(", ")}}]. Coordinates are 0 to 1000.`,
  ].join("\n");
}

/** Stops a small model that repeats itself. */
const MAX_OBJECTS = 40;

/** The JSON Schema that the answer must follow. Without it, this model writes broken JSON. */
export function createLocalSchema({ labels, attributes }: DetectDefinition): object {
  const properties = {
    label: { type: "string", enum: labels.map(({ name }) => name) },
    bbox_2d: {
      type: "array",
      items: { type: "integer", minimum: 0, maximum: 1_000 },
      minItems: 4,
      maxItems: 4,
    },
    ...describeAttributes(attributes),
  };
  return { type: "array", maxItems: MAX_OBJECTS, items: strictObject(properties) };
}

/** For a larger model, which understands the descriptions of the labels. */
export function createPrompt({ labels, attributes }: DetectDefinition): string {
  const example = ['"label": "..."', '"bbox_2d": [xmin, ymin, xmax, ymax]'];
  for (const { name } of attributes) example.push(`"${name}": "..."`);
  return [
    "Find every object in this photo that matches one of these labels:",
    ...labels.map(({ name, description }) => `- ${name}: ${description}`),
    "",
    "Return one item for each separate object, with a box that fits tightly around the visible part.",
    "bbox_2d is [xmin, ymin, xmax, ymax], with whole numbers from 0 to 1000 for the whole width and height of the photo.",
    ...attributes.map(
      ({ name, allowed_values }) => `${name} is one of: ${allowed_values.join(", ")}.`,
    ),
    "Do not guess, and do not return the same object twice. Return an empty list if there are none.",
    // Some models get no schema, because their platform refuses it.
    `Answer only with JSON in this format: {"objects": [{${example.join(", ")}}]}`,
  ].join("\n");
}

/** Follows the rules that OpenAI and Groq have for "strict": an object around everything. */
export function createSchema({ labels, attributes }: DetectDefinition): object {
  return strictObject({
    objects: {
      type: "array",
      items: strictObject({
        label: { type: "string", enum: labels.map(({ name }) => name) },
        bbox_2d: { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4 },
        ...describeAttributes(attributes),
      }),
    },
  });
}

const describeAttributes = (attributes: AttributeDefinition[]): Record<string, object> =>
  Object.fromEntries(
    attributes.map(({ name, allowed_values }) => [name, { type: "string", enum: allowed_values }]),
  );

/** Every field must be there, and no others. */
export const strictObject = (properties: Record<string, object>): object => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
