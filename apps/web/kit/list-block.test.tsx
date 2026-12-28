import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Schema } from "../lib/api";
import { announceChange } from "./changes";
import { CardsBlock, type CardsOptions, RowsBlock } from "./list-block";
import { type ListAnswer, REFRESH_AFTER_MS } from "./use-list";

interface Thing {
  id: string;
  name: string;
  day: string;
  ready: boolean;
}

const THINGS = "/api/v1/things";
const schema: Schema<ListAnswer<Thing>> = {
  safeParse: (value) => ({ success: true, data: value as ListAnswer<Thing> }),
};
const thing = (name: string, changes: Partial<Thing> = {}): Thing => ({
  id: `id-${name}`,
  name,
  day: "Today",
  ready: true,
  ...changes,
});

/** What the API answers now. */
let answer: (path: string) => Response | Promise<Response>;
let requests: string[];
const gives = (items: Thing[], next_cursor: string | null = null) => {
  answer = () => Response.json({ items, next_cursor });
};
const fails = () => {
  answer = () => Promise.reject(new TypeError("Failed to fetch"));
};

beforeEach(() => {
  vi.useFakeTimers();
  requests = [];
  vi.stubGlobal("fetch", (path: string) => {
    requests.push(path);
    return Promise.resolve(answer(path));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const press = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await wait();
};
const names = () => screen.queryAllByRole("listitem").map(({ textContent }) => textContent);

async function open(options: Partial<CardsOptions<Thing>> = {}) {
  render(
    <CardsBlock
      from={THINGS}
      schema={schema}
      card={({ id, name }) => <a href={`/things/${id}`}>{name}</a>}
      empty={{ text: "There are no things yet.", link: { href: "/new", name: "Add a thing" } }}
      {...options}
    />,
  );
  await wait();
}

it("says that it loads, and then shows what there is", async () => {
  let arrive: (response: Response) => void = () => undefined;
  answer = () => new Promise((resolve) => (arrive = resolve));
  await open({ title: "Things" });
  expect(screen.getByRole("status").textContent).toBe("Loading…");
  expect(screen.queryByText("There are no things yet.")).toBeNull();

  arrive(Response.json({ items: [thing("One"), thing("Two")], next_cursor: null }));
  await wait();
  expect(within(screen.getByRole("region", { name: "Things" })).getAllByRole("link")).toHaveLength(
    2,
  );
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

it("offers what a person can do when there is nothing yet", async () => {
  gives([]);
  await open();
  expect(screen.getByText("There are no things yet.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Add a thing" }).getAttribute("href")).toBe("/new");
});

it("keeps the focus on the button while it tries again, and then gives it to the list", async () => {
  fails();
  await open();
  screen.getByRole("button", { name: "Try again" }).focus();

  let arrive: (response: Response) => void = () => undefined;
  answer = () => new Promise((resolve) => (arrive = resolve));
  await press("Try again");
  expect(document.activeElement?.textContent).toBe("Loading…");

  arrive(Response.json({ items: [thing("One")], next_cursor: null }));
  await wait();
  expect(document.activeElement).toBe(screen.getByRole("link", { name: "One" }));
});

it("says why it failed, and tries again", async () => {
  fails();
  await open();
  expect(screen.getByRole("alert").textContent).toContain("VIE cannot be reached.");
  expect(screen.queryByText("There are no things yet.")).toBeNull();

  gives([thing("One")]);
  await press("Try again");
  expect(names()).toEqual(["One"]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("shows older items, and the keyboard goes on with the first new one", async () => {
  gives([thing("One")], "after one");
  await open();
  gives([thing("Two"), thing("Three")]);
  await press("Show older");

  expect(requests.at(-1)).toBe(`${THINGS}?cursor=after%20one`);
  expect(names()).toEqual(["One", "Two", "Three"]);
  expect(document.activeElement?.textContent).toBe("Two");
  expect(screen.queryByRole("button")).toBeNull();
});

it("puts the keyboard on a new card, also when nothing in it can be used", async () => {
  gives([thing("One")], "more");
  await open({ card: ({ name }) => name });
  gives([thing("Two")]);
  await press("Show older");
  expect(document.activeElement?.textContent).toBe("Two");
});

it("keeps what it shows when older items do not come", async () => {
  gives([thing("One")], "more");
  await open();
  fails();
  await press("Show older");
  expect(names()).toEqual(["One"]);
  expect(screen.getByRole("alert")).toBeTruthy();

  gives([thing("Two")]);
  await press("Try again");
  expect(requests.at(-1)).toBe(`${THINGS}?cursor=more`);
  expect(names()).toEqual(["One", "Two"]);
});

it("looks for news only while an item can still change", async () => {
  gives([thing("One", { ready: false })]);
  await open({
    card: ({ name, ready }) => `${name}: ${ready ? "ready" : "working"}`,
    canChange: ({ ready }) => !ready,
  });
  await wait(REFRESH_AFTER_MS);
  expect(requests).toHaveLength(2);
  expect(names()).toEqual(["One: working"]);

  gives([thing("One")]);
  await wait(REFRESH_AFTER_MS);
  expect(names()).toEqual(["One: ready"]);
  await wait(REFRESH_AFTER_MS * 5);
  expect(requests).toHaveLength(3);
});

it("loads again when a form on the same page changed something", async () => {
  gives([thing("One")]);
  await open();
  gives([thing("New"), thing("One")]);
  act(() => {
    announceChange("/api/v1/other-things");
  });
  await wait();
  expect(names()).toEqual(["One"]);

  act(() => {
    announceChange(THINGS);
  });
  await wait();
  expect(names()).toEqual(["New", "One"]);
});

it("tries the same thing again when loading after a change failed", async () => {
  gives([thing("One")], "more");
  await open();
  fails();
  act(() => {
    announceChange(THINGS);
  });
  await wait();

  gives([thing("New"), thing("One")], "more");
  await press("Try again");
  expect(requests.at(-1)).toBe(THINGS);
  expect(names()).toEqual(["New", "One"]);
});

it("puts items with the same words together, also when older ones come later", async () => {
  gives([thing("One"), thing("Two", { day: "Yesterday" })], "more");
  await open({ groupBy: ({ day }) => day });
  gives([thing("Three", { day: "Yesterday" })]);
  await press("Show older");

  expect(screen.getAllByRole("heading").map(({ textContent }) => textContent)).toEqual([
    "Today",
    "Yesterday",
  ]);
  expect(screen.getAllByRole("list").map(({ textContent }) => textContent)).toEqual([
    "One",
    "TwoThree",
  ]);
});

it("shows rows with a name for each value, and says when one is missing", async () => {
  gives([thing("One", { day: null as unknown as string })]);
  render(
    <RowsBlock
      from={THINGS}
      schema={schema}
      columns={{ name: "Name", day: "Day" }}
      empty={{ text: "Nothing" }}
    />,
  );
  await wait();
  expect(names()).toEqual(["Name: OneDay: None"]);
});
