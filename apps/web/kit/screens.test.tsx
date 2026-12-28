import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { definePage, type Screen } from "./define-page";
import { ScreenView } from "./screen-view";
import { makeMenu, SCREENS } from "./screens";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.resetModules();
});

const page = (path: Screen["path"], changes: Partial<Screen> = {}) =>
  definePage({ path, title: `Title of ${path}`, description: "A page", blocks: [], ...changes });

describe("the menu", () => {
  it("has a group for each kind of page, in a fixed order", () => {
    const menu = makeMenu([
      page("/late", { menu: { group: "Set up", icon: "chip", order: 2 } }),
      page("/early", { menu: { group: "Set up", icon: "pulse", order: 1, name: "Early" } }),
      page("/help", { menu: { group: "Help", icon: "pulse", order: 0 } }),
      page("/photos", { menu: { group: "Photos", icon: "photo", order: 9 } }),
      page("/hidden"),
    ]);
    expect(menu).toEqual([
      { name: "Photos", items: [{ path: "/photos", name: "Title of /photos", icon: "photo" }] },
      {
        name: "Set up",
        items: [
          { path: "/early", name: "Early", icon: "pulse" },
          { path: "/late", name: "Title of /late", icon: "chip" },
        ],
      },
      { name: "Help", items: [{ path: "/help", name: "Title of /help", icon: "pulse" }] },
    ]);
  });

  it("has no empty group", () => {
    const menu = makeMenu([page("/a", { menu: { group: "Set up", icon: "chip", order: 1 } })]);
    expect(menu.map(({ name }) => name)).toEqual(["Set up"]);
  });
});

describe("the page files", () => {
  it("each have their own address", () => {
    const paths = SCREENS.map(({ path }) => path);
    expect(paths).toContain("/");
    expect(new Set(paths).size).toBe(paths.length);
  });

  it.each([
    ["development", true],
    ["production", false],
  ])("in %s, the page with all parts exists: %s", async (mode, exists) => {
    vi.stubEnv("NODE_ENV", mode);
    vi.resetModules();
    const { findScreen, makeMenu: makeMenuNow } = await import("./screens");
    const paths = makeMenuNow().flatMap(({ items }) => items.map(({ path }) => path));
    expect(findScreen("/components") !== undefined).toBe(exists);
    expect(paths.includes("/components")).toBe(exists);
    expect(paths).toContain("/analyses");
  });
});

describe("a page", () => {
  it("shows its title, its buttons and its blocks in order", () => {
    render(
      <ScreenView
        screen={page("/a", {
          title: "Things",
          intro: "All your things.",
          actions: <button type="button">Add</button>,
          blocks: [<p key="1">First</p>, <p key="2">Second</p>],
        })}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Things");
    expect(screen.getByRole("main").textContent).toBe("ThingsAll your things.AddFirstSecond");
  });

  it("leaves the title to a block that shows its own", () => {
    render(<ScreenView screen={page("/a", { ownTitle: true, blocks: [<h1 key="1">Mine</h1>] })} />);
    expect(screen.getAllByRole("heading").map(({ textContent }) => textContent)).toEqual(["Mine"]);
  });
});
