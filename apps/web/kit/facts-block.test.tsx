import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Schema } from "../lib/api";
import { announceChange } from "./changes";
import { FactsBlock } from "./facts-block";

interface Usage {
  photos: number;
}
const USAGE = "/api/v1/usage";
const schema: Schema<Usage> = {
  safeParse: (value) => ({ success: true, data: value as Usage }),
};

let answer: () => Response | Promise<Response>;

beforeEach(() => {
  answer = () => Response.json({ photos: 12 });
  vi.stubGlobal("fetch", () => Promise.resolve(answer()));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
const value = () => screen.queryByRole("definition")?.textContent;

async function open() {
  render(
    <FactsBlock
      title="This month"
      from={USAGE}
      schema={schema}
      show={({ photos }) => [["Photos", photos]]}
    />,
  );
  expect(screen.getByRole("status").textContent).toBe("Loading…");
  await settle();
}

it("shows each value with its name", async () => {
  await open();
  expect(screen.getByRole("term").textContent).toBe("Photos");
  expect(value()).toBe("12");
  expect(screen.queryByRole("status")).toBeNull();
});

it("says why it failed, and tries again", async () => {
  answer = () => Promise.reject(new TypeError("Failed to fetch"));
  await open();
  expect(screen.getByRole("alert").textContent).toContain("VIE cannot be reached.");

  answer = () => Response.json({ photos: 13 });
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await settle();
  expect(value()).toBe("13");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("loads again after a change, and keeps the old value when that fails", async () => {
  await open();
  answer = () => Response.json({ photos: 14 });
  act(() => {
    announceChange(USAGE);
  });
  await settle();
  expect(value()).toBe("14");

  answer = () => Promise.reject(new TypeError("Failed to fetch"));
  act(() => {
    announceChange(USAGE);
  });
  await settle();
  expect(value()).toBe("14");
  expect(screen.getByRole("alert")).toBeTruthy();
});
