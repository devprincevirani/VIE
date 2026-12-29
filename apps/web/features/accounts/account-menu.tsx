"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { ApiError, NO_ANSWER, sendJson } from "../../lib/api";
import { loadPage } from "../../lib/load-page";
import { popupStyle } from "../../ui/dropdown";
import { Icon } from "../../ui/icon";
import { ROLE_NAMES, useUser } from "./account";
import { tellOtherTabs } from "./other-tabs";
import { LOGIN } from "./where-to-go";

const ENTRY =
  "flex min-h-11 w-full cursor-pointer items-center rounded-control px-2.5 text-left font-semibold -outline-offset-2 hover:bg-idle-band";

/** The name of the person who is logged in, and what they can do with their account. */
export function AccountMenu({
  align,
  className = "",
}: {
  align: "left" | "right";
  className?: string;
}) {
  const id = useId();
  const user = useUser();
  const list = useRef<HTMLDivElement>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!user) return null;

  const logOut = async () => {
    if (isLeaving) return;
    setIsLeaving(true);
    setProblem(null);
    try {
      await sendJson("/api/v1/auth/logout", NO_ANSWER);
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      // With "unauthorized" the session is already over, and that is what the person wants.
      if (known?.code !== "unauthorized") {
        setProblem(`You are still logged in. ${known?.message ?? "VIE did not answer."}`);
        setIsLeaving(false);
        return;
      }
    }
    tellOtherTabs();
    loadPage(LOGIN);
  };

  return (
    <div className={className}>
      <button
        type="button"
        popoverTarget={id}
        title={user.name}
        className="flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2 rounded-control px-2.5 text-left font-semibold -outline-offset-3 hover:bg-idle-band"
      >
        <Icon name="person" className="size-5.5 max-sm:hidden" />
        <span className="min-w-0 flex-1 truncate">{user.name}</span>
        <Icon name="chevron" className="size-4.5" />
      </button>
      <div ref={list} id={id} popover="auto" className={popupStyle(align)}>
        <p className="px-2.5 pt-2 pb-2.5 text-small wrap-anywhere text-ink-soft">
          <span className="block font-semibold text-ink">{user.name}</span>
          {ROLE_NAMES[user.role]}, {user.email}
        </p>
        <Link
          href="/password"
          className={ENTRY}
          onClick={() => {
            list.current?.hidePopover();
          }}
        >
          Change password
        </Link>
        <button type="button" className={ENTRY} onClick={() => void logOut()}>
          {isLeaving ? "Logging out…" : "Log out"}
        </button>
        <div role="alert">
          {problem !== null && <p className="px-2.5 py-2 text-small text-bad">{problem}</p>}
        </div>
      </div>
    </div>
  );
}
