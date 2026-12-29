"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { HELP_GROUP } from "../../kit/define-page";
import type { MenuGroup, MenuItem } from "../../kit/screens";
import { Icon } from "../../ui/icon";
import { useUser } from "../accounts/account";
import { AccountMenu } from "../accounts/account-menu";
import { ThemeButton } from "./theme-button";

/**
 * On the left of a computer. On a phone, the name is on top and the pages are at the bottom. The
 * pages of the help group are at the bottom left of a computer, and next to the name on a phone.
 */
export function SiteHeader({ menu }: { menu: MenuGroup[] }) {
  const current = usePathname();
  const allowed = useAllowed(menu);
  const pages = allowed.filter(({ name }) => name !== HELP_GROUP);
  const help = allowed.find(({ name }) => name === HELP_GROUP)?.items ?? [];
  const last = useRef(current);
  // The button or link that opened a page is gone or behind. The keyboard goes on in the new page.
  useEffect(() => {
    if (last.current === current) return;
    last.current = current;
    const main = document.querySelector("main");
    if (!main) return;
    main.tabIndex = -1;
    main.focus({ preventScroll: true });
  }, [current]);

  return (
    <header className="px-4 py-2 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto lg:px-3.5 lg:py-5">
      <div className="flex flex-wrap items-center justify-between lg:mb-3">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2.5 rounded-control lg:px-2.5"
        >
          <svg viewBox="0 0 24 24" className="size-6.5" aria-hidden="true">
            <path
              d="M3 8.5V3h5.5M15.5 3H21v5.5M21 15.5V21h-5.5M8.5 21H3v-5.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.25"
            />
            <circle cx="12" cy="12" r="3.75" className="fill-signal" />
          </svg>
          <span className="text-title font-bold">VIE</span>
        </Link>
        <div className="flex min-w-0 flex-wrap items-center justify-end">
          <HelpOnPhone items={help} current={current} />
          <ThemeButton />
          {/* As wide as the space next to the others, but never too small for a short name. */}
          <AccountMenu
            align="right"
            className="max-w-[clamp(7.5rem,100vw-12.5rem,14rem)] min-w-0 lg:hidden"
          />
        </div>
      </div>
      {pages.length > 0 && (
        <nav
          aria-label="Pages"
          className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:static lg:block lg:border-0 lg:bg-transparent lg:pb-0"
        >
          {pages.map((group) => (
            <div key={group.name} className="contents lg:block">
              <p
                id={`menu-${group.name}`}
                className="hidden px-2.5 pt-4 pb-1 text-small text-ink-soft lg:block"
              >
                {group.name}
              </p>
              <ul role="list" aria-labelledby={`menu-${group.name}`} className="contents lg:block">
                {group.items.map(({ path, name, icon }) => (
                  <li key={path} className="min-w-0 flex-1">
                    <Link
                      href={path}
                      aria-current={isAt(path, current) ? "page" : undefined}
                      className="group flex min-h-15 flex-col items-center justify-center gap-0.5 text-center text-[min(0.9375rem,3.9vw)] text-ink-soft -outline-offset-3 hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-control lg:px-2.5 lg:text-left lg:text-base lg:hover:bg-idle-band lg:aria-[current=page]:bg-card"
                    >
                      <Icon
                        name={icon}
                        className="size-5.5 group-aria-[current=page]:text-signal"
                      />
                      {name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      )}
      <HelpOnComputer items={help} current={current} />
      <AccountMenu align="left" className="pt-1 max-lg:hidden" />
    </header>
  );
}

/** Only the pages that this person can open. Before the login there are none. */
function useAllowed(menu: MenuGroup[]): MenuGroup[] {
  const user = useUser();
  if (user === null) return [];
  return menu
    .map(({ name, items }) => ({
      name,
      items: items.filter(({ forAdmins }) => !forAdmins || user.role === "admin"),
    }))
    .filter(({ items }) => items.length > 0);
}

interface HelpProps {
  items: MenuItem[];
  current: string;
}

/** Only icons, because the names have no space next to the name of VIE. */
function HelpOnPhone({ items, current }: HelpProps) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={HELP_GROUP} className="lg:hidden">
      <ul role="list" className="flex">
        {items.map(({ path, name, icon }) => (
          <li key={path}>
            <Link
              href={path}
              aria-label={name}
              title={name}
              aria-current={isAt(path, current) ? "page" : undefined}
              className="grid size-11 place-items-center rounded-control text-ink-soft hover:text-ink aria-[current=page]:bg-signal-band aria-[current=page]:text-signal-ink"
            >
              <Icon name={icon} className="size-5.5" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Small and at the bottom, so the pages for photos stay the first thing that people see. */
function HelpOnComputer({ items, current }: HelpProps) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={HELP_GROUP} className="mt-auto pt-6 max-lg:hidden">
      <ul role="list">
        {items.map(({ path, name, icon }) => (
          <li key={path}>
            <Link
              href={path}
              aria-current={isAt(path, current) ? "page" : undefined}
              className="group flex min-h-11 items-center gap-3 rounded-control px-2.5 text-small text-ink-soft -outline-offset-3 hover:bg-idle-band hover:text-ink aria-[current=page]:bg-card aria-[current=page]:font-semibold aria-[current=page]:text-ink"
            >
              <Icon name={icon} className="size-4.5 group-aria-[current=page]:text-signal" />
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A result belongs to the history, and so does a comparison of results. */
const isAt = (path: string, current: string): boolean =>
  path === current ||
  (path !== "/" && current.startsWith(`${path}/`)) ||
  (path === "/analyses" && current === "/compare");
