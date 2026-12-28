"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import type { MenuGroup } from "../../kit/screens";
import { Icon } from "../../ui/icon";
import { ThemeButton } from "./theme-button";

/** On the left of a computer. On a phone, the name is on top and the pages are at the bottom. */
export function SiteHeader({ menu }: { menu: MenuGroup[] }) {
  const current = usePathname();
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
    <header className="px-4 py-2 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:px-3.5 lg:py-5">
      <div className="flex items-center justify-between lg:mb-3">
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
        <ThemeButton />
      </div>
      <nav
        aria-label="Pages"
        className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:static lg:block lg:border-0 lg:bg-transparent lg:pb-0"
      >
        {menu.map((group) => (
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
                    <Icon name={icon} className="size-5.5 group-aria-[current=page]:text-signal" />
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </header>
  );
}

/** A result belongs to the history. */
const isAt = (path: string, current: string): boolean =>
  path === current || (path !== "/" && current.startsWith(`${path}/`));
