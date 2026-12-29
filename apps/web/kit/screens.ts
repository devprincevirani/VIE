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
  forAdmins?: boolean;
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
      .flatMap(({ menu, ...screen }) => (menu?.group === group ? [{ ...screen, menu }] : []))
      .toSorted((a, b) => a.menu.order - b.menu.order)
      .map(({ path, title, forAdmins, menu }) => ({
        path,
        name: menu.name ?? title,
        icon: menu.icon,
        ...(forAdmins && { forAdmins }),
      })),
  })).filter(({ items }) => items.length > 0);
}

export type PageRule = "for_admins" | "without_login";

/** Who may open a page, by its path. A page without a rule is for everyone who is logged in. */
export const makePageRules = (screens: Screen[] = SCREENS): Record<string, PageRule> =>
  Object.fromEntries(
    screens.flatMap(({ path, forAdmins, withoutLogin }): [string, PageRule][] => {
      if (forAdmins) return [[path, "for_admins"]];
      return withoutLogin ? [[path, "without_login"]] : [];
    }),
  );
