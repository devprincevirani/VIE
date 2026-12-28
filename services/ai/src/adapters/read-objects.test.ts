import type { DetectDefinition } from "@vie/contracts";
import { describe, expect, it } from "vitest";
import { readObjects } from "./read-objects.js";

const task: DetectDefinition = {
  type: "detect",
  labels: ["window", "door", "kitchen_cabinet", "light_switch", "glass"].map((name) => ({
    name,
    description: "",
  })),
  attributes: [{ name: "condition", allowed_values: ["good", "very_worn"] }],
};
const read = (text: string) => readObjects(text, task, "x-first");
const labels = (text: string) => read(text)?.map(({ label }) => label);
const item = (label: string, box: number[], more: object = {}) =>
  JSON.stringify({ label, bbox_2d: box, ...more });

const door = item("door", [100, 200, 300, 600]);
const window = item("window", [500, 0, 1000, 400]);

describe("the box", () => {
  it("is changed to parts of the photo from the top left", () => {
    expect(read(`[${door}]`)).toEqual([
      {
        label: "door",
        box: { x: 0.1, y: 0.2, width: 0.2, height: 0.4 },
        attributes: {},
        confidence: null,
      },
    ]);
  });

  it("can have y first, as Gemini gives it", () => {
    const text = '[{"label": "door", "box_2d": [200, 100, 600, 300]}]';
    expect(readObjects(text, task, "y-first")).toEqual(read(`[${door}]`));
  });

  it("is repaired when its corners are swapped or outside the photo", () => {
    expect(read(`[${item("door", [300, 600, 100, 200])}]`)).toEqual(read(`[${door}]`));
    expect(read(`[${item("door", [-50, 900, 400, 1200])}]`)?.[0]?.box).toEqual({
      x: 0,
      y: 0.9,
      width: 0.4,
      height: 0.1,
    });
  });

  it.each([[[100, 100, 100, 300]], [[100, 300, 200, 300]], [[1100, 0, 1200, 500]]])(
    "is dropped when nothing of it is visible: %j",
    (box) => {
      expect(labels(`[${item("door", box)}, ${window}]`)).toEqual(["window"]);
    },
  );
});

describe("the text around and inside the answer", () => {
  it.each([
    ["a code block", `\`\`\`json\n[${door}, ${window}]\n\`\`\``],
    ["other text", `Here is [the list]: [${door}, ${window}] I hope {this} helps.`],
    ["an object around the list", `{"objects": [${door}, ${window}]}`],
    ["one object on each line", `${door}\n${window}`],
    ["a comma too many", `[${door}, ${window},]`],
    [
      "an answer that was cut off in a number",
      `[${door}, ${window}, {"label": "door", "bbox_2d": [1`,
    ],
    ["an answer that was cut off in a word", `{"objects": [${door}, ${window}, {"label": "do`],
    ["an item without a box", `[${door}, {"label": "door"}, ${window}]`],
  ])("may have %s", (_name, text) => {
    expect(labels(text)).toEqual(["door", "window"]);
  });

  it("may have brackets inside a string", () => {
    expect(labels(`[${item("door", [1, 2, 3, 4], { note: 'a "]}" sign' })}]`)).toEqual(["door"]);
  });

  it.each(["[]", '{"objects": []}', "```json\n[ ]\n```"])(
    "may say that nothing was found: %s",
    (text) => {
      expect(read(text)).toEqual([]);
    },
  );

  it.each([
    "",
    "I see a door and a window.",
    '[{"label": "door", "bbox_2d": [100, 200',
    '{"error": "no photo"}',
    '[{"label": "door"}]',
  ])("is not usable without any complete object: %s", (text) => {
    expect(read(text)).toBeNull();
  });
});

describe("a broken answer", () => {
  it("with many open brackets does not keep the worker busy", () => {
    const start = performance.now();
    expect(read("[".repeat(200_000))).toBeNull();
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe("the label", () => {
  it.each([
    ["Kitchen Cabinets", "kitchen_cabinet"],
    ["light-switches", "light_switch"],
    ["DOOR", "door"],
    ["glass", "glass"],
  ])("%s is read as %s", (said, label) => {
    expect(labels(`[${item(said, [0, 0, 10, 10])}]`)).toEqual([label]);
  });

  it("is dropped when it is not in the task, even if nothing is left", () => {
    expect(labels(`[${item("cat", [0, 0, 10, 10])}, ${door}]`)).toEqual(["door"]);
    expect(labels(`[${item("cat", [0, 0, 10, 10])}]`)).toEqual([]);
  });
});

describe("attributes", () => {
  it.each([
    [{ condition: "Very worn" }, { condition: "very_worn" }],
    [{ attributes: { condition: "good" } }, { condition: "good" }],
    [{ condition: "broken" }, {}],
    [{ condition: 3, color: "white" }, {}],
  ])("%j are read as %j", (given, expected) => {
    expect(read(`[${item("door", [0, 0, 10, 10], given)}]`)?.[0]?.attributes).toEqual(expected);
  });
});

describe("a repeated object", () => {
  it("is kept once", () => {
    const almost = item("door", [102, 201, 300, 598]);
    expect(read(`[${[door, almost, door, almost].join()}]`)).toEqual(read(`[${door}]`));
  });

  it("is not another label in the same place, or the same label next to it", () => {
    const text = [
      item("door", [100, 200, 300, 600]),
      item("glass", [100, 200, 300, 600]),
      item("door", [200, 200, 400, 600]),
    ];
    expect(labels(`[${text.join()}]`)).toEqual(["door", "glass", "door"]);
  });
});
