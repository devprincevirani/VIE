import type { RecognitionProfile } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ScreenView } from "../../kit/screen-view";
import templates from "../../screens/templates";
import { AsAdmin, AsUser } from "../accounts/fake-accounts";
import { BUILT_IN, CAR, READY_MADE, savedTemplates } from "./fake-templates";

let saved: RecognitionProfile[];
/** What each address answers, such as "POST /api/v1/recognition-profiles". */
let answers: Record<string, () => Response>;
let requests: { address: string; body: unknown }[];

const LIST = "/api/v1/recognition-profiles";

beforeEach(() => {
  // jsdom has no dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  saved = [];
  requests = [];
  answers = {
    [`GET ${LIST}`]: () => Response.json(savedTemplates(...saved)),
    [`POST ${LIST}`]: () => {
      saved = [CAR];
      return Response.json(CAR, { status: 201 });
    },
    [`DELETE ${LIST}/${CAR.id}`]: () => {
      saved = [];
      return new Response(null, { status: 204 });
    },
  };
  vi.stubGlobal("fetch", (path: string, { method = "GET", body }: RequestInit) => {
    const address = `${method} ${path}`;
    requests.push({ address, body: typeof body === "string" ? JSON.parse(body) : undefined });
    const answer = answers[address]?.();
    return answer ? Promise.resolve(answer) : Promise.reject(new TypeError("Nothing answers"));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows the saved templates with what a person can do with them", async () => {
  saved = [CAR];
  await open();

  const own = card("Your templates", "Car damage");
  expect(own.textContent).toContain("Finds damage on a car.");
  expect(own.textContent).toContain("Gives you: can_drive, damages, part, severity, place");
  expect(linksOf(own)).toEqual({
    "Use on a photo: Car damage": `/?template=${CAR.id}`,
    "Change: Car damage": `/templates/${CAR.id}`,
  });
  expect(within(own).getByRole("button", { name: "Delete template: Car damage" })).toBeTruthy();

  const builtIn = card("Your templates", "Home");
  expect(builtIn.textContent).toContain("Finds: window, ceiling light");
  expect(linksOf(builtIn)).toEqual({
    "Use on a photo: Home": `/?template=${BUILT_IN.id}`,
    "Make a copy: Home": `/templates/new?copy=${BUILT_IN.id}`,
  });
  expect(within(builtIn).queryByRole("button")).toBeNull();
  expect(screen.getByRole("link", { name: "New template" }).getAttribute("href")).toBe(
    "/templates/new",
  );
});

it("shows a user only what they can use", async () => {
  saved = [CAR];
  await open(AsUser);
  expect(linksOf(card("Your templates", "Car damage"))).toEqual({
    "Use on a photo: Car damage": `/?template=${CAR.id}`,
  });
  expect(linksOf(card("Your templates", "Home"))).toEqual({
    "Use on a photo: Home": `/?template=${BUILT_IN.id}`,
  });
  expect(screen.queryByRole("region", { name: "Ready-made" })).toBeNull();
  expect(screen.queryByRole("link", { name: "New template" })).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

it("adds a ready-made one at once", async () => {
  await open();
  expect(screen.getByText(/^You have no template of your own yet/)).toBeTruthy();
  await press("Add: Car damage");

  const { name, description, task } = READY_MADE;
  expect(requests).toContainEqual({
    address: `POST ${LIST}`,
    body: { name, description, task },
  });
  expect(card("Your templates", "Car damage")).toBeTruthy();
  const message = screen.getByText(/^Car damage is now under Your templates/);
  expect(linksOf(message)).toEqual({ "Change it": `/templates/${CAR.id}` });
  expect(message.parentElement).toBe(document.activeElement);

  const readyMade = card("Ready-made", "Car damage");
  expect(within(readyMade).getByText("Added")).toBeTruthy();
  expect(within(readyMade).queryByRole("button")).toBeNull();
});

it("says at the card why it could not add one", async () => {
  answers[`POST ${LIST}`] = () => problem("name", "This name is already used.");
  await open();
  await press("Add: Car damage");
  const readyMade = card("Ready-made", "Car damage");
  expect(within(readyMade).getByRole("alert").textContent).toBe("This name is already used.");
  expect(within(readyMade).getByRole("button")).toBeTruthy();
});

it("asks before it deletes one", async () => {
  saved = [CAR];
  await open();
  await press("Delete template: Car damage");
  expect(requests.some(({ address }) => address.startsWith("DELETE"))).toBe(false);
  await press("Delete template");
  expect(screen.getByText("Car damage was deleted.")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Change: Car damage" })).toBeNull();
});

it("says when the templates do not load, and tries again", async () => {
  const works = answers;
  answers = {};
  await open();
  expect(screen.getByText(/^VIE cannot be reached/)).toBeTruthy();
  answers = works;
  await press("Try again");
  expect(screen.queryByText(/^VIE cannot be reached/)).toBeNull();
  expect(card("Your templates", "Home")).toBeTruthy();
});

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

async function open(wrapper = AsAdmin) {
  render(<ScreenView screen={templates} />, { wrapper });
  await settle();
}

async function press(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
}

function card(section: string, name: string): HTMLElement {
  const heading = within(screen.getByRole("region", { name: section })).getByRole("heading", {
    name,
  });
  const item = heading.closest("li");
  if (!item) throw new Error(`There is no card for ${name}.`);
  return item;
}

const linksOf = (element: HTMLElement) =>
  Object.fromEntries(
    within(element)
      .queryAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]),
  );

function problem(path: string, message: string): Response {
  return Response.json(
    {
      type: "about:blank",
      title: "Invalid request",
      status: 400,
      code: "invalid_request",
      detail: "The request is not valid.",
      request_id: "test",
      errors: [{ path, message }],
    },
    { status: 400 },
  );
}
