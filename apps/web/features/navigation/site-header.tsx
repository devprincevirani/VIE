"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const PAGES = [
  { href: "/", name: "Analyze" },
  { href: "/analyses", name: "History" },
  { href: "/ai-models", name: "AI models" },
  { href: "/status", name: "Status" },
];

export function SiteHeader() {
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
    <header className="mx-auto flex min-h-16 w-full max-w-page flex-wrap items-center justify-between gap-x-6 px-5 sm:px-8">
      <Link href="/" className="flex min-h-11 items-center gap-2.5 rounded-control">
        <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
          <path
            d="M3 8.5V3h5.5M15.5 3H21v5.5M21 15.5V21h-5.5M8.5 21H3v-5.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
          />
          <circle cx="12" cy="12" r="3.75" fill="currentColor" />
        </svg>
        <span className="text-title font-bold">VIE</span>
      </Link>
      <nav aria-label="Pages">
        <ul role="list" className="-mx-3 flex flex-wrap">
          {PAGES.map(({ href, name }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={href === current ? "page" : undefined}
                className="flex min-h-11 items-center rounded-control px-3 text-ink-soft decoration-2 underline-offset-8 hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:underline"
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
