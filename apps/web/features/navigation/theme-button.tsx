"use client";

import { Button } from "../../ui/button";
import { Icon } from "../../ui/icon";
import { useTheme } from "./theme";

/** Shows what a person gets: a sun on a dark page, and a moon on a light one. */
export function ThemeButton() {
  const [theme, switchTheme] = useTheme();
  const name = `Switch to ${theme === "dark" ? "light" : "dark"} mode`;
  return (
    <Button tone="quiet" size="icon" aria-label={name} title={name} onClick={switchTheme}>
      {/* The page knows the theme before React does, so the CSS chooses and the icon never jumps. */}
      <Icon name="sun" className="size-5.5 not-in-data-[theme=dark]:hidden" />
      <Icon name="moon" className="size-5.5 in-data-[theme=dark]:hidden" />
    </Button>
  );
}
