import { useSyncExternalStore } from "react";
import { DEVICE_IS_DARK, THEME_KEY } from "./theme-script";

export type Theme = "light" | "dark";

/** Some browsers block the storage. The choice then lasts until the page is closed. */
let unsaved: Theme | null = null;
const listeners = new Set<() => void>();

/**
 * Light or dark, the same in every open tab. VIE follows the computer or phone until a person
 * switches to the other one, and follows it again when they switch back.
 */
export function useTheme(): [theme: Theme, switchTheme: () => void] {
  // The server does not know it.
  return [useSyncExternalStore(listen, readTheme, () => "light" as const), switchTheme];
}

const themeOfDevice = (): Theme => (window.matchMedia(DEVICE_IS_DARK).matches ? "dark" : "light");
const readTheme = (): Theme => readChoice() ?? themeOfDevice();

function listen(onChange: () => void): () => void {
  const device = window.matchMedia(DEVICE_IS_DARK);
  const update = () => {
    showTheme();
    onChange();
  };
  const updateFromOtherTab = () => {
    unsaved = null;
    update();
  };
  showTheme();
  listeners.add(update);
  device.addEventListener("change", update);
  window.addEventListener("storage", updateFromOtherTab);
  return () => {
    listeners.delete(update);
    device.removeEventListener("change", update);
    window.removeEventListener("storage", updateFromOtherTab);
  };
}

function readChoice(): Theme | null {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // See "unsaved".
  }
  return unsaved;
}

function switchTheme() {
  const theme = readTheme() === "dark" ? "light" : "dark";
  unsaved = theme === themeOfDevice() ? null : theme;
  try {
    if (unsaved) localStorage.setItem(THEME_KEY, unsaved);
    else localStorage.removeItem(THEME_KEY);
  } catch {
    // See "unsaved".
  }
  for (const update of listeners) update();
}

function showTheme() {
  const root = document.documentElement;
  root.dataset["theme"] = readTheme();
  // The edge of the browser on a phone has the color of the page.
  const ground = getComputedStyle(root).getPropertyValue("--color-ground");
  for (const edge of document.querySelectorAll('meta[name="theme-color"]')) {
    if (ground) edge.setAttribute("content", ground);
  }
}
