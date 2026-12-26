import type { AnalysisSummary } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HistoryPage } from "./history-page";

const summary = (changes: Partial<AnalysisSummary> = {}): AnalysisSummary => ({
  id: crypto.randomUUID(),
  status: "completed",
  ai: "local",
  created_at: "2026-12-26T10:00:00.000Z",
  finished_at: "2026-12-26T10:01:00.000Z",
  error: null,
  image_id: crypto.randomUUID(),
  object_count: 3,
  ...changes,
});

let list: (cursor: string | null) => Response | Promise<Response>;

beforeEach(() => {
  vi.stubGlobal("fetch", (path: string) => {
    if (path.includes("/images/")) return Promise.reject(new TypeError("No pictures in this test"));
    return Promise.resolve(list(new URL(path, "http://vie").searchParams.get("cursor")));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
const rows = () => screen.queryAllByRole("link").map(({ textContent }) => textContent);

it("shows each analysis with its result, also when the pictures do not load", async () => {
  const running = summary({ status: "running", ai: "online", object_count: 0 });
  list = () =>
    Response.json({ items: [running, summary(), summary({ object_count: 0 })], next_cursor: null });
  render(<HistoryPage />);
  await settle();

  expect(rows()).toEqual([
    expect.stringMatching(/^Still working.*Google Gemini$/),
    expect.stringMatching(/^3 objects found.*Local AI$/),
    expect.stringMatching(/^Nothing found/),
  ]);
  expect(screen.getAllByRole("link")[0]?.getAttribute("href")).toBe(`/analyses/${running.id}`);
  expect(screen.queryByRole("button")).toBeNull();
});

it("adds older ones, and keeps what it shows when that fails", async () => {
  list = () => Response.json({ items: [summary()], next_cursor: "older" });
  render(<HistoryPage />);
  await settle();

  list = () => Promise.reject(new TypeError("Failed to fetch"));
  fireEvent.click(screen.getByRole("button", { name: "Show older" }));
  await settle();
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(rows()).toHaveLength(1);

  list = (cursor) =>
    Response.json({ items: cursor === "older" ? [summary()] : [], next_cursor: null });
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await settle();
  expect(rows()).toHaveLength(2);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("offers to analyze a photo when there is nothing yet", async () => {
  list = () => Response.json({ items: [], next_cursor: null });
  render(<HistoryPage />);
  await settle();
  expect(screen.getByRole("link", { name: "Analyze a photo" }).getAttribute("href")).toBe("/");
});
