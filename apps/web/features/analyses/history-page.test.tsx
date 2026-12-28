import type { AnalysisSummary } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ScreenView } from "../../kit/screen-view";
import { REFRESH_AFTER_MS } from "../../kit/use-list";
import history from "../../screens/history";

const summary = (changes: Partial<AnalysisSummary> = {}): AnalysisSummary => ({
  id: crypto.randomUUID(),
  status: "completed",
  ai: "local",
  ai_name: "Local AI",
  created_at: "2026-12-26T10:00:00.000Z",
  finished_at: "2026-12-26T10:01:00.000Z",
  error: null,
  image_id: crypto.randomUUID(),
  object_count: 3,
  profile_name: "Renovation",
  task: "detect",
  ...changes,
});

let list: (cursor: string | null) => Response | Promise<Response>;
let picture: () => Response | Promise<Response>;

beforeEach(() => {
  picture = () => Promise.reject(new TypeError("No pictures in this test"));
  vi.stubGlobal("fetch", (path: string) => {
    if (path.includes("/images/")) return Promise.resolve(picture());
    return Promise.resolve(list(new URL(path, "http://vie").searchParams.get("cursor")));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
/** The photo cards. The page also has a link to analyze a new photo. */
const cards = () =>
  screen.queryAllByRole("link").filter((link) => link.getAttribute("href") !== "/");
const rows = () => cards().map(({ textContent }) => textContent);

it("shows each analysis with its result, also when the pictures do not load", async () => {
  const running = summary({ status: "running", ai: "online", ai_name: "Groq", object_count: 0 });
  list = () =>
    Response.json({ items: [running, summary(), summary({ object_count: 0 })], next_cursor: null });
  render(<ScreenView screen={history} />);
  await settle();

  expect(rows()).toEqual([
    expect.stringMatching(/^Still working.*Groq$/),
    expect.stringMatching(/^3 objects found.*Local AI$/),
    expect.stringMatching(/^Nothing found/),
  ]);
  expect(cards()[0]?.getAttribute("href")).toBe(`/analyses/${running.id}`);
  expect(screen.queryByRole("button")).toBeNull();
});

it("names the template of an answer that a person designed", async () => {
  const own = { task: "extract", profile_name: "Vehicle damage" } as const;
  list = () =>
    Response.json({
      items: [
        summary({ ...own, object_count: 0 }),
        summary({ ...own, object_count: 2 }),
        summary({ ...own, object_count: 0, status: "failed" }),
      ],
      next_cursor: null,
    });
  render(<ScreenView screen={history} />);
  await settle();
  expect(rows()).toEqual([
    expect.stringMatching(/^Answer ready.*Local AI, Vehicle damage$/),
    expect.stringMatching(/^Answer ready.*Local AI, Vehicle damage$/),
    expect.stringMatching(/^Failed.*Local AI, Vehicle damage$/),
  ]);
});

it("adds older ones, and keeps what it shows when that fails", async () => {
  list = () => Response.json({ items: [summary()], next_cursor: "older" });
  render(<ScreenView screen={history} />);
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
  // "Show older" is gone, so the keyboard goes on with the first new row.
  expect(document.activeElement).toBe(cards()[1]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("puts the photos of one day together, and says when each one was made", async () => {
  list = () =>
    Response.json({
      items: [
        summary({ created_at: "2026-12-26T12:00:00.000Z" }),
        summary({ created_at: "2026-12-26T10:00:00.000Z" }),
        summary({ created_at: "2026-12-20T10:00:00.000Z" }),
      ],
      next_cursor: null,
    });
  render(<ScreenView screen={history} />);
  await settle();
  const lists = screen.getAllByRole("list");
  expect(lists.map((one) => one.querySelectorAll("time").length)).toEqual([2, 1]);
  expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
  expect(lists[1]?.querySelector("time")?.dateTime).toBe("2026-12-20T10:00:00.000Z");
});

it("says that it still loads", async () => {
  list = () => new Promise(() => undefined);
  render(<ScreenView screen={history} />);
  await settle();
  expect(screen.getByRole("status").textContent).toBe("Loading…");
});

it("offers to analyze a photo when there is nothing yet", async () => {
  list = () => Response.json({ items: [], next_cursor: null });
  render(<ScreenView screen={history} />);
  await settle();
  expect(screen.getByRole("link", { name: "Analyze a photo" }).getAttribute("href")).toBe("/");
});

it("names each picture, and says which photos were deleted", async () => {
  list = () => Response.json({ items: [summary()], next_cursor: null });
  picture = () =>
    Response.json({
      id: crypto.randomUUID(),
      status: "ready",
      file_name: "kitchen.jpg",
      width: 1200,
      height: 800,
      rejected_reason: null,
      display_url: "/files/display.jpg",
      thumbnail_url: "/files/thumbnail.jpg",
      created_at: "2026-12-26T10:00:00.000Z",
    });
  const { unmount } = render(<ScreenView screen={history} />);
  await settle();
  expect(screen.getByRole("img", { name: "kitchen.jpg" }).getAttribute("src")).toBe(
    "/files/thumbnail.jpg",
  );
  unmount();

  picture = () =>
    Response.json(
      {
        type: "about:blank",
        title: "Not found",
        status: 404,
        code: "not_found",
        detail: "There is no photo with this ID.",
        request_id: "test",
      },
      { status: 404 },
    );
  render(<ScreenView screen={history} />);
  await settle();
  expect(rows()).toEqual([expect.stringMatching(/^Photo deleted3 objects found/)]);
  expect(screen.queryByRole("img")).toBeNull();
});

it("shows by itself when an analysis is finished", async () => {
  vi.useFakeTimers();
  const running = summary({ status: "running", object_count: 0, finished_at: null });
  list = () => Response.json({ items: [running], next_cursor: null });
  render(<ScreenView screen={history} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(rows()).toEqual([expect.stringMatching(/^Still working/)]);

  list = () =>
    Response.json({
      items: [{ ...running, status: "completed", object_count: 2 }],
      next_cursor: null,
    });
  await act(() => vi.advanceTimersByTimeAsync(REFRESH_AFTER_MS));
  expect(rows()).toEqual([expect.stringMatching(/^2 objects found/)]);
  vi.useRealTimers();
});

it("puts the results of the same photo on one card, and offers to compare them", async () => {
  const groq = summary({ ai_name: "Groq", object_count: 17 });
  const local = summary({ object_count: 5 });
  const failed = summary({ ai_name: "Google Gemini", status: "failed", object_count: 0 });
  const own = summary({ task: "extract", profile_name: "Vehicle damage", object_count: 0 });
  list = () => Response.json({ items: [groq, own, local, failed], next_cursor: null });
  // Every upload has its own ID. The small copy of the photo is the same.
  vi.stubGlobal("fetch", (path: string) => {
    if (path.startsWith("/files/")) return Promise.resolve(new Response("the same picture"));
    if (!path.includes("/images/")) return Promise.resolve(list(null));
    return Promise.resolve(
      Response.json({
        id: path.split("/").at(-1),
        status: "ready",
        file_name: "image.jpg",
        width: 1200,
        height: 800,
        rejected_reason: null,
        display_url: "/files/display.jpg",
        thumbnail_url: "/files/thumbnail.jpg",
        created_at: "2026-12-26T10:00:00.000Z",
      }),
    );
  });
  render(<ScreenView screen={history} />);
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));

  expect(screen.getAllByRole("img")).toHaveLength(1);
  expect(rows()).toEqual([
    expect.stringMatching(/^17 objects found.*Groq$/),
    expect.stringMatching(/^Answer ready.*Local AI, Vehicle damage$/),
    expect.stringMatching(/^5 objects found.*Local AI$/),
    expect.stringMatching(/^Failed.*Google Gemini$/),
    "Compare",
  ]);
  expect(cards()[0]?.getAttribute("href")).toBe(`/analyses/${groq.id}`);
  // Not with the answer to a template, because that did something else.
  expect(cards()[4]?.getAttribute("href")).toBe(`/compare?ids=${groq.id},${local.id}`);
});
