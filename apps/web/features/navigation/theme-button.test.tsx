import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ThemeButton } from "./theme-button";
import { THEME_KEY, THEME_SCRIPT } from "./theme-script";

let deviceIsDark: boolean;
const device = new EventTarget();

beforeEach(() => {
  deviceIsDark = false;
  localStorage.clear();
  delete document.documentElement.dataset["theme"];
  vi.stubGlobal("matchMedia", () =>
    Object.defineProperty(device, "matches", { configurable: true, get: () => deviceIsDark }),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const shown = () => document.documentElement.dataset["theme"];
const switchTo = (theme: string) =>
  fireEvent.click(screen.getByRole("button", { name: `Switch to ${theme} mode` }));
function setDevice(isDark: boolean) {
  deviceIsDark = isDark;
  act(() => {
    device.dispatchEvent(new Event("change"));
  });
}

it("follows the device until a person switches, and again after they switch back", () => {
  render(<ThemeButton />);
  expect(shown()).toBe("light");
  setDevice(true);
  expect(shown()).toBe("dark");

  switchTo("light");
  expect(shown()).toBe("light");
  setDevice(false);
  setDevice(true);
  expect(shown()).toBe("light");

  switchTo("dark");
  expect(shown()).toBe("dark");
  setDevice(false);
  expect(shown()).toBe("light");
});

it("remembers the choice, and takes over the choice of another tab", () => {
  localStorage.setItem(THEME_KEY, "dark");
  render(<ThemeButton />);
  expect(shown()).toBe("dark");
  localStorage.setItem(THEME_KEY, "light");
  fireEvent(window, new Event("storage"));
  expect(shown()).toBe("light");
  expect(screen.getByRole("button", { name: "Switch to dark mode" })).toBeTruthy();
});

it("still works when the browser blocks the storage", () => {
  const blocked = () => {
    throw new DOMException("Blocked", "SecurityError");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(blocked);
  render(<ThemeButton />);
  switchTo("dark");
  expect(shown()).toBe("dark");
  switchTo("light");
  expect(shown()).toBe("light");
});

it.each([
  ["dark", false, "dark"],
  ["light", true, "light"],
  [null, true, "dark"],
  [null, false, "light"],
  ["something else", true, "dark"],
])("starts the page with %s, on a dark device: %s, as %s", (saved, isDark, expected) => {
  if (saved !== null) localStorage.setItem(THEME_KEY, saved);
  deviceIsDark = isDark;
  // The browser runs it from the page, before anything else.
  window.eval(THEME_SCRIPT);
  expect(shown()).toBe(expected);
});
