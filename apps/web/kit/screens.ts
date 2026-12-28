import { MENU_GROUPS, type Screen } from "./define-page";

const files = import.meta.glob<Screen>("../screens/*.tsx", { eager: true, import: "default" });

export const SCREENS: Screen[] = Object.values(files).filter(
  ({ onlyInDevelopment }) => !onlyInDevelopment || process.env.NODE_ENV !== "production",
);

export const findScreen = (path: string): Screen | undefined =>
  SCREENS.find((screen) => screen.path === path);

export interface MenuItem {
  path: string;
  name: string;
  icon: NonNullable<Screen["menu"]>["icon"];
}
export interface MenuGroup {
  name: string;
  items: MenuItem[];
}

/** The menu is made from the page files, so a new page is in it by itself. */
export function makeMenu(screens: Screen[] = SCREENS): MenuGroup[] {
  return MENU_GROUPS.map((group) => ({
    name: group,
    items: screens
      .flatMap(({ path, title, menu }) => (menu?.group === group ? [{ path, title, menu }] : []))
      .toSorted((a, b) => a.menu.order - b.menu.order)
      .map(({ path, title, menu }) => ({ path, name: menu.name ?? title, icon: menu.icon })),
  })).filter(({ items }) => items.length > 0);
}
