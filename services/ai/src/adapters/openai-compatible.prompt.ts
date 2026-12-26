import type { TaskDefinition } from "@vie/contracts";

/**
 * For the small local model. It gets the names without their descriptions: with them, it missed
 * large objects such as doors and cabinets, and reported damage in rooms without any.
 */
export function createLocalPrompt({ labels, attributes }: TaskDefinition): string {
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
export function createLocalSchema({ labels, attributes }: TaskDefinition): object {
  const properties = {
    label: { type: "string", enum: labels.map(({ name }) => name) },
    bbox_2d: {
      type: "array",
      items: { type: "integer", minimum: 0, maximum: 1_000 },
      minItems: 4,
      maxItems: 4,
    },
    ...Object.fromEntries(
      attributes.map(({ name, allowed_values }) => [
        name,
        { type: "string", enum: allowed_values },
      ]),
    ),
  };
  return {
    type: "array",
    maxItems: MAX_OBJECTS,
    items: {
      type: "object",
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    },
  };
}
