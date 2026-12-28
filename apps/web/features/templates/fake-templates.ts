import type {
  ExtractDefinition,
  ReadyMadeProfile,
  RecognitionProfile,
  RecognitionProfilesResponse,
} from "@vie/contracts";

// Made-up answers for the tests of every page that shows templates.

const SAVED_AT = "2026-12-28T10:00:00.000Z";

export const BUILT_IN: RecognitionProfile = {
  id: "0199a000-0000-7000-8000-0000000000e1",
  name: "Home",
  description: "Finds things in a home.",
  is_built_in: true,
  version: 1,
  task: {
    type: "detect",
    labels: [
      { name: "window", description: "A window with its frame." },
      { name: "ceiling_light", description: "" },
    ],
    attributes: [{ name: "condition", allowed_values: ["good", "worn"] }],
  },
  updated_at: SAVED_AT,
};

export const CAR_TASK: ExtractDefinition = {
  type: "extract",
  instructions: "List the damage of this car.",
  answer: {
    kind: "group",
    hint: "",
    fields: [
      { name: "can_drive", shape: { kind: "yes_no", hint: "" } },
      {
        name: "damages",
        shape: {
          kind: "list",
          hint: "",
          item: {
            kind: "group",
            hint: "",
            fields: [
              { name: "part", shape: { kind: "text", hint: "the damaged part" } },
              {
                name: "severity",
                shape: { kind: "choice", hint: "", choices: ["low", "medium", "high"] },
              },
              { name: "place", shape: { kind: "box", hint: "" } },
            ],
          },
        },
      },
    ],
  },
};

export const CAR: RecognitionProfile = {
  id: "0199a000-0000-7000-8000-0000000000e2",
  name: "Car damage",
  description: "Finds damage on a car.",
  is_built_in: false,
  version: 2,
  task: CAR_TASK,
  updated_at: SAVED_AT,
};

export const READY_MADE: ReadyMadeProfile = {
  key: "car-damage",
  name: CAR.name,
  description: CAR.description,
  task: CAR_TASK,
};

export const savedTemplates = (...items: RecognitionProfile[]): RecognitionProfilesResponse => ({
  items: [BUILT_IN, ...items],
  ready_made: [READY_MADE],
});
