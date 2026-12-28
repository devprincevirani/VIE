// The server puts this script in the page, so this file has no browser code of its own.

export const THEME_KEY = "vie-theme";
export const DEVICE_IS_DARK = "(prefers-color-scheme: dark)";

/** Runs before the page is drawn, so a dark page never starts with a white flash. */
export const THEME_SCRIPT = `(() => {
  let theme;
  try { theme = localStorage.getItem("${THEME_KEY}"); } catch {}
  if (theme !== "light" && theme !== "dark") theme = matchMedia("${DEVICE_IS_DARK}").matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
})()`;
