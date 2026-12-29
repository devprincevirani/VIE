import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { makeMenu } from "../../kit/screens";
import { AsAdmin, AsUser, BEN } from "../accounts/fake-accounts";
import { fakeCore, refuse, settle } from "../accounts/fake-core";
import { SiteHeader } from "./site-header";

const { loadPage } = vi.hoisted(() => ({ loadPage: vi.fn() }));
vi.mock("../../lib/load-page", () => ({ loadPage }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

let core: ReturnType<typeof fakeCore>;
beforeEach(() => {
  core = fakeCore();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  HTMLElement.prototype.hidePopover = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  loadPage.mockClear();
  localStorage.clear();
});

const open = (wrapper?: typeof AsUser) =>
  render(<SiteHeader menu={makeMenu()} />, wrapper ? { wrapper } : {});
const pages = () =>
  within(screen.getByRole("navigation", { name: "Pages" }))
    .getAllByRole("link")
    .map(({ textContent }) => textContent);
/** A phone and a computer each have their own, and the CSS hides the other. jsdom has no CSS. */
const logOut = async () => {
  const [button] = screen.getAllByRole("button", { name: "Log out", hidden: true });
  if (button) fireEvent.click(button);
  await settle();
};

it("shows an admin every page, and a user only their own", () => {
  open(AsAdmin);
  expect(pages()).toEqual(["Analyze", "History", "AI models", "Templates", "Users"]);
  cleanup();
  open(AsUser);
  expect(pages()).toEqual(["Analyze", "History", "Templates"]);
});

it("has no pages and no name before the login", () => {
  open();
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.queryByText("Log out")).toBeNull();
  expect(screen.getByRole("link", { name: "VIE" })).toBeTruthy();
});

it("opens a small menu with the name of the person", () => {
  open(AsUser);
  const [button] = screen.getAllByRole("button", { name: "Ben" });
  const list = document.getElementById(button?.getAttribute("popovertarget") ?? "");
  expect(list?.textContent).toBe(`BenUser, ${BEN.email}Change passwordLog out`);
  const link = list?.querySelector("a");
  expect(link?.getAttribute("href")).toBe("/password");
});

it("logs out with a new page, so nothing stays in memory", async () => {
  core.answers["POST /auth/logout"] = () => new Response(null, { status: 204 });
  open(AsUser);
  await logOut();
  expect(core.asked).toEqual(["POST /auth/logout"]);
  expect(loadPage).toHaveBeenCalledExactlyOnceWith("/login");
  // This tells the other tabs.
  expect(localStorage.getItem("vie-account")).not.toBeNull();
});

it("also opens the login when the session was already over", async () => {
  core.answers["POST /auth/logout"] = refuse(401, "unauthorized", "Log in first.");
  open(AsUser);
  await logOut();
  expect(loadPage).toHaveBeenCalledExactlyOnceWith("/login");
});

it("never says that a person is logged out when they are not", async () => {
  open(AsUser);
  await logOut();
  expect(loadPage).not.toHaveBeenCalled();
  expect(screen.getByText(/^You are still logged in. VIE cannot be reached./)).toBeTruthy();
});
