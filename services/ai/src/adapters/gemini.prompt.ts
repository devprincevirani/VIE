import type { DetectDefinition } from "@vie/contracts";

export function createGeminiPrompt({ labels, attributes }: DetectDefinition): string {
  return [
    "Find every object in this photo that matches one of these labels:",
    ...labels.map(({ name, description }) => `- ${name}: ${description}`),
    "",
    "Return one item for each separate object, with a box that fits tightly around the visible part.",
    "box_2d is [ymin, xmin, ymax, xmax], with whole numbers from 0 to 1000.",
    ...(attributes.length > 0
      ? [
          "Give each object these attributes. Leave one out if the photo does not show it clearly:",
          ...attributes.map(
            ({ name, allowed_values }) => `- ${name}: ${allowed_values.join(", ")}`,
          ),
        ]
      : []),
    "Do not guess, and do not return the same object twice. Return an empty list if there are none.",
  ].join("\n");
}

/** The JSON Schema that Gemini must follow. */
export function createGeminiSchema({ labels, attributes }: DetectDefinition): object {
  return {
    type: "array",
    items: {
      type: "object",
      properties: {
        label: { type: "string", enum: labels.map(({ name }) => name) },
        box_2d: { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4 },
        ...(attributes.length > 0 && {
          attributes: {
            type: "object",
            properties: Object.fromEntries(
              attributes.map(({ name, allowed_values }) => [
                name,
                { type: "string", enum: allowed_values },
              ]),
            ),
          },
        }),
      },
      required: ["label", "box_2d"],
    },
  };
}
