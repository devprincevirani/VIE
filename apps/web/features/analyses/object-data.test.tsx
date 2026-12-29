import type { Analysis } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { NumberedObject } from "./describe-analysis";
import { ObjectData } from "./object-data";
import type { Checks } from "./use-checks";

const ID = "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01";
const objects = ["ceiling_light", "door", "wall"].map((label, index): NumberedObject => ({
  number: index + 1,
  color: "#ffd60a",
  object: {
    id: label,
    label,
    attributes: label === "wall" ? {} : { condition: "very_worn" },
    box: { x: 0.1, y: 0.1, width: 0.2, height: 0.3 },
    outline: null,
    confidence: null,
    execution_id: ID,
  },
}));

const analysis: Analysis = {
  contract_version: "1.0",
  id: ID,
  status: "completed",
  ai: "local",
  ai_name: "Local AI – Fast",
  profile: { id: ID, name: "Renovation", version: 1 },
  images: [
    { id: ID, classifications: [], objects: objects.map(({ object }) => object), texts: [] },
  ],
  data: null,
  executions: [],
  validation: { schema_valid: true, rule_violations: [] },
  review: { status: "not_required", reasons: [] },
  error: null,
  created_at: "2026-12-26T10:00:00.000Z",
  started_at: null,
  finished_at: null,
};

const open = (checks: Checks = new Map(), answerJson: string | null = null) =>
  render(
    <ObjectData
      objects={objects}
      checks={checks}
      fileName="vie-1"
      analysis={analysis}
      answerJson={answerJson}
    />,
  );
const press = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
const cells = () =>
  screen
    .getAllByRole("row")
    .map((row) => [...row.querySelectorAll("th, td")].map(({ textContent }) => textContent));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("starts with a table in words, without a column for checks", () => {
  open();
  expect(cells()).toEqual([
    ["No.", "Name", "Condition"],
    ["1", "Ceiling light", "Very worn"],
    ["2", "Door", "Very worn"],
    ["3", "Wall", ""],
  ]);
  expect(screen.getByRole("button", { name: "Save CSV" })).toBeTruthy();
});

it("shows what a person checked next to the answer of the AI", () => {
  open(
    new Map([
      ["ceiling_light", { verdict: "right" }],
      ["door", { verdict: "wrong", label: "kitchen_cabinet" }],
      ["wall", { verdict: "wrong" }],
    ] as const),
  );
  expect(cells().map((row) => row.at(-1))).toEqual([
    "Your check",
    "Right",
    "Kitchen cabinet",
    "Wrong",
  ]);
  press("JSON");
  const text = screen.getByRole("region", { name: "Objects as JSON" }).textContent;
  expect(JSON.parse(text)).toEqual(objects.map(({ object }) => object));
  expect(screen.getByRole("button", { name: "Save CSV" })).toBeTruthy();
});

it("says that a program needs a key, and gives the JSON until then", async () => {
  const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  open();
  press("Use in software");
  const text = screen.getByRole("region", { name: "Use in software" }).textContent;
  expect(text).toContain("Keys for programs come later.");
  expect(text).toContain(`${window.location.origin}/api/v1/analyses/${ID}`);
  expect(text).not.toContain("curl");
  press("Copy");
  await act(() => Promise.resolve());
  expect(writeText).toHaveBeenCalledWith(JSON.stringify(analysis, null, 2));
  expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save JSON" })).toBeTruthy();
});

it("gives the JSON that a person designed for a template", () => {
  open(new Map(), '{ "room": "kitchen" }');
  press("JSON");
  expect(screen.getByRole("region", { name: "Answer as JSON" }).textContent).toBe(
    '{ "room": "kitchen" }',
  );
  expect(screen.queryByRole("region", { name: "Objects as JSON" })).toBeNull();
});
