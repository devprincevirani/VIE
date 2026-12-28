import type { Analysis } from "@vie/contracts";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ScreenView } from "../../kit/screen-view";
import compare from "../../screens/compare";
import { compareObjects } from "./compare-objects";

const id = (last: number) => `0199a3c1-2222-7aaa-8bbb-00000000000${last}`;
const IMAGE_ID = id(9);

const analysis = (number: number, ai_name: string, labels: string[]): Analysis => ({
  contract_version: "1.0",
  validation: { schema_valid: true, rule_violations: [] },
  review: { status: "not_required", reasons: [] },
  started_at: "2026-12-26T10:00:00.000Z",
  id: id(number),
  status: "completed",
  ai: "online",
  ai_name,
  profile: { id: id(8), name: "Renovation", version: 1 },
  images: [
    {
      id: IMAGE_ID,
      classifications: [],
      texts: [],
      objects: labels.map((label, index) => ({
        id: `${id(number).slice(0, -3)}a${number}${index}`,
        label,
        attributes: {},
        box: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
        outline: null,
        confidence: null,
        execution_id: id(7),
      })),
    },
  ],
  data: null,
  executions: [],
  error: null,
  created_at: "2026-12-26T10:00:00.000Z",
  finished_at: "2026-12-26T10:00:11.000Z",
});
/** The result of a template that a person made. */
const answer = (
  number: number,
  ai_name: string,
  labels: string[],
  profile: Analysis["profile"] = { id: id(6), name: "Vehicle damage", version: 2 },
): Analysis => ({ ...analysis(number, ai_name, labels), profile, data: { color: "red" } });
const notFound = () =>
  Response.json(
    {
      type: "about:blank",
      title: "Not found",
      status: 404,
      code: "not_found",
      detail: "There is nothing with this ID.",
      request_id: "test",
    },
    { status: 404 },
  );

let address: string;
let results: Analysis[];
let photo: () => Response;
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(address) }));

beforeEach(() => {
  results = [
    analysis(1, "Groq", ["sink", "door", "door"]),
    analysis(2, "Google Gemini", ["sink", "door"]),
  ];
  address = `ids=${id(1)},${id(2)}`;
  photo = () =>
    Response.json({
      id: IMAGE_ID,
      status: "ready",
      file_name: "kitchen.jpg",
      width: 1200,
      height: 800,
      rejected_reason: null,
      display_url: "/files/display.jpg",
      thumbnail_url: "/files/thumbnail.jpg",
      created_at: "2026-12-26T10:00:00.000Z",
    });
  vi.stubGlobal("fetch", (path: string) => {
    if (path.includes("/images/")) return Promise.resolve(photo());
    const found = results.find((one) => path.endsWith(one.id));
    return Promise.resolve(found ? Response.json(found) : notFound());
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open() {
  render(<ScreenView screen={compare} />);
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
}

it("counts each kind of object in every result, and puts the differences first", () => {
  expect(compareObjects(results)).toEqual([
    { label: "door", counts: [2, 1], isSame: false },
    { label: "sink", counts: [1, 1], isSame: true },
  ]);
});

it("shows every result with its boxes, and says in words where they differ", async () => {
  await open();
  expect(screen.getByRole("status").textContent).toBe(
    "The AIs found the same number for 1 of 2 kinds of objects.",
  );
  const picture = screen.getByRole("img", { name: "The photo with the boxes of Groq" });
  expect(picture.parentElement?.querySelectorAll("[data-small-box]")).toHaveLength(3);
  expect(screen.getAllByText("Total time: 11 s")).toHaveLength(2);
  expect(screen.getByRole("link", { name: "Open result of Groq" }).getAttribute("href")).toBe(
    `/analyses/${id(1)}`,
  );

  const table = within(screen.getByRole("region", { name: "Number of each object" }));
  expect(table.getAllByRole("row").map(({ textContent }) => textContent)).toEqual([
    "ObjectGroqGoogle Gemini",
    "DoorDifferent21",
    "Sink11",
  ]);
});

it("counts labels that JavaScript also uses", () => {
  expect(
    compareObjects([analysis(1, "Groq", ["constructor"]), analysis(2, "Groq", ["toString"])]),
  ).toEqual([
    { label: "constructor", counts: [1, 0], isSame: false },
    { label: "toString", counts: [0, 1], isSame: false },
  ]);
});

it("offers the answers of a template that have no objects", async () => {
  results = [answer(1, "Groq", []), answer(2, "Google Gemini", [])];
  await open();
  expect(screen.getByRole("status").textContent).toBe(
    "These answers have no objects to count. Open each one to read it.",
  );
  expect(screen.getAllByText("The answer is ready.")).toHaveLength(2);
  expect(screen.getAllByText("Template: Vehicle damage")).toHaveLength(2);
  expect(screen.queryByText(/0 objects/)).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.getAllByRole("link", { name: /^Open result of/ })).toHaveLength(2);
});

it("counts the objects in the answers of one template", async () => {
  results = [answer(1, "Groq", ["Front door", "wheel"]), answer(2, "Google Gemini", [])];
  await open();
  expect(screen.getByRole("status").textContent).toBe(
    "The AIs found the same number for 0 of 2 kinds of objects.",
  );
  expect(screen.getByText("The answer is ready, with 2 objects.")).toBeTruthy();
  expect(screen.getByRole("table")).toBeTruthy();
});

it("does not compare results of different templates", async () => {
  results = [
    analysis(1, "Groq", ["sink"]),
    answer(2, "Groq", []),
    answer(3, "Groq", [], { id: id(5), name: "Shop shelf", version: 1 }),
  ];
  address = `ids=${id(1)},${id(2)},${id(3)}`;
  await open();
  expect(screen.getByRole("status").textContent).toMatch(/^These results come from different/);
  for (const name of ["Renovation", "Vehicle damage", "Shop shelf"]) {
    expect(screen.getByText(`Template: ${name}`)).toBeTruthy();
  }
  expect(screen.getByText("1 object")).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

it("tells two results of one AI apart", async () => {
  results = [analysis(1, "Groq", ["sink"]), analysis(2, "Groq", ["sink"])];
  await open();
  for (const { textContent } of screen.getAllByRole("columnheader").slice(1)) {
    expect(textContent).toMatch(/^Groq, \d/);
  }
});

it("asks for a photo when the address has less than two results", async () => {
  address = `ids=${id(1)}`;
  await open();
  expect(screen.getByRole("link", { name: "Open History" }).getAttribute("href")).toBe("/analyses");
});

it("shows the others when one result does not exist", async () => {
  address = `ids=${id(1)},${id(2)},${id(5)}`;
  await open();
  expect(screen.getByText("This result does not exist.")).toBeTruthy();
  expect(screen.getByRole("table")).toBeTruthy();
});

it("still compares the numbers when the photo was deleted", async () => {
  photo = notFound;
  await open();
  expect(screen.getAllByText("Photo deleted")).toHaveLength(2);
  expect(screen.getByRole("table")).toBeTruthy();
});
