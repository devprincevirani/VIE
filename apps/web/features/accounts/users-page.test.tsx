import type { User } from "@vie/contracts";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ScreenView } from "../../kit/screen-view";
import users from "../../screens/users";
import { ANNA, AsAdmin, BEN } from "./fake-accounts";
import { fakeCore, refuse, settle } from "./fake-core";

const PASSWORD = "a made-up password";
const BEN_AT = `PATCH /users/${BEN.id}`;
let people: User[];
let core: ReturnType<typeof fakeCore>;

beforeEach(() => {
  // jsdom has no dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  people = [ANNA, BEN];
  core = fakeCore();
  core.answers["GET /users"] = () => Response.json({ items: people });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open() {
  render(<ScreenView screen={users} />, { wrapper: AsAdmin });
  await settle();
}
const person = (email: string) => {
  const found = screen.getAllByRole("listitem").find((item) => item.textContent.includes(email));
  if (!found) throw new Error(`${email} is not in the list.`);
  return found;
};
const press = async (name: string, where: HTMLElement = document.body) => {
  fireEvent.click(within(where).getByRole("button", { name }));
  await settle();
};
const fill = (values: Record<string, string>) => {
  for (const [name, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(name), { target: { value } });
  }
};
const message = () => screen.getByRole("status").textContent;
const buttonsOf = (email: string) =>
  within(person(email))
    .queryAllByRole("button")
    .map(({ textContent }) => textContent);

it("shows everyone, and nothing to change about yourself", async () => {
  people = [ANNA, { ...BEN, is_blocked: true }];
  await open();
  expect(person(ANNA.email).textContent).toBe("Anna You Admin, anna@example.com");
  expect(buttonsOf(ANNA.email)).toEqual([]);
  expect(person(BEN.email).textContent).toContain("Ben  BlockedUser, ben@example.com");
  expect(buttonsOf(BEN.email)).toEqual(["New password: Ben", "Make admin: Ben", "Unblock: Ben"]);
});

it("adds a person, and says that the admin must give them the password", async () => {
  const dora: User = { ...BEN, id: ANNA.id.replace("f1", "f4"), name: "Alma", email: "a@b.co" };
  core.answers["POST /users"] = refuse(400, "invalid_request", "Not valid.", [
    { path: "email", message: "Someone already has this email address." },
  ]);
  await open();
  await press("Add a person");
  expect(document.activeElement).toBe(screen.getByLabelText("Name"));
  fill({ Name: "Alma", "Email address": "a@b.co", Password: PASSWORD });
  await press("Add person");
  expect(screen.getByText("Someone already has this email address.")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByLabelText("Email address"));

  core.answers["POST /users"] = () => Response.json(dora, { status: 201 });
  await press("Admin", screen.getByRole("group", { name: "Role" }));
  await press("Add person");
  const sent = { name: "Alma", email: "a@b.co", password: PASSWORD };
  expect(core.bodies).toEqual([
    { ...sent, role: "user" },
    { ...sent, role: "admin" },
  ]);
  expect(message()).toContain("Give Alma the password yourself, because VIE sends no email.");
  // In the order of the names, and the keyboard goes on there.
  expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual([
    "Alma  ",
    "Anna You ",
    "Ben  ",
  ]);
  expect(document.activeElement?.textContent).toBe("Alma  ");
  expect(screen.queryByLabelText("Password")).toBeNull();
});

it("closes the form without adding anyone", async () => {
  await open();
  await press("Add a person");
  await press("Cancel");
  expect(screen.queryByLabelText("Name")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add a person" }));
  expect(core.bodies).toEqual([]);
});

it("gives a new password, and says that the admin must tell it", async () => {
  await open();
  await press("New password: Ben");
  const password = screen.getByLabelText("New password");
  expect(document.activeElement).toBe(password);
  fill({ "New password": "short" });
  await press("Save password");
  expect(screen.getByText("Use at least 10 characters.")).toBeTruthy();
  expect(core.bodies).toEqual([]);

  fill({ "New password": PASSWORD });
  core.answers[BEN_AT] = refuse(503, "service_unavailable", "Try again in a minute.");
  await press("Save password");
  expect(within(person(BEN.email)).getByText("Try again in a minute.")).toBeTruthy();
  core.answers[BEN_AT] = () => Response.json(BEN);
  await press("Save password");
  expect(core.bodies.at(-1)).toEqual({ password: PASSWORD });
  expect(message()).toContain("Give Ben the password yourself, because VIE sends no email.");
  expect(message()).not.toContain(PASSWORD);
  expect(screen.queryByLabelText("New password")).toBeNull();
});

it.each([
  { start: BEN, action: "Make admin", role: "admin", then: "Make user", says: "an admin" },
  {
    start: { ...BEN, role: "admin" as const },
    action: "Make user",
    role: "user",
    then: "Make admin",
    says: "a user",
  },
])("asks before $action", async ({ start, action, role, then, says }) => {
  people = [ANNA, start];
  core.answers[BEN_AT] = () => Response.json({ ...start, role });
  await open();
  await press(`${action}: Ben`);
  const question = screen.getByRole("dialog");
  expect(within(question).getByRole("heading").textContent).toBe(`Make Ben ${says}?`);
  expect(core.bodies).toEqual([]);
  await press("Cancel", question);
  expect(screen.queryByRole("dialog")).toBeNull();

  await press(`${action}: Ben`);
  await press(action, screen.getByRole("dialog"));
  expect(core.bodies).toEqual([{ role }]);
  expect(message()).toBe(`Ben is now ${says}.`);
  expect(buttonsOf(BEN.email)).toContain(`${then}: Ben`);
});

it("keeps the question open and says why the last admin cannot change", async () => {
  core.answers[BEN_AT] = refuse(409, "conflict", "VIE needs at least one admin.");
  await open();
  await press("Block: Ben");
  await press("Block", screen.getByRole("dialog"));
  expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe(
    "VIE needs at least one admin.",
  );
  expect(message()).toBe("");
  expect(buttonsOf(BEN.email)).toContain("Block: Ben");
});

it("blocks a person after a question, and unblocks them at once", async () => {
  await open();
  core.answers[BEN_AT] = () => Response.json({ ...BEN, is_blocked: true });
  await press("Block: Ben");
  await press("Block", screen.getByRole("dialog"));
  expect(message()).toBe("Ben cannot log in anymore.");
  expect(person(BEN.email).querySelector("h2")?.textContent).toContain("Blocked");

  core.answers[BEN_AT] = refuse(404, "not_found", "This person does not exist.");
  await press("Unblock: Ben");
  expect(within(person(BEN.email)).getByText("This person does not exist.")).toBeTruthy();
  core.answers[BEN_AT] = () => Response.json(BEN);
  await press("Unblock: Ben");
  expect(core.bodies).toEqual([{ is_blocked: true }, { is_blocked: false }, { is_blocked: false }]);
  expect(message()).toBe("Ben can log in again.");
  expect(person(BEN.email).textContent).not.toContain("Blocked");
});

it("says when the list does not load, and tries again", async () => {
  const works = core.answers["GET /users"];
  delete core.answers["GET /users"];
  await open();
  expect(screen.getByRole("alert").textContent).toContain("VIE cannot be reached.");
  if (works) core.answers["GET /users"] = works;
  await press("Try again");
  expect(person(BEN.email)).toBeTruthy();
});
