"use client";

import { type MeResponse, meResponseSchema, type User } from "@vie/contracts";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ApiError, getJson, onLoginNeeded } from "../../lib/api";
import { useRepeat } from "../ai-models/use-ai-models";
import { type Account, AccountContext } from "./account";
import { isAboutAccount, tellOtherTabs } from "./other-tabs";

/** Knows who is logged in. It asks once, and again only when that may have changed. */
export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isAsking = useRef(false);
  const logins = useRef(0);

  const askAgain = useCallback(async () => {
    // Core can refuse many requests at once, and one question is enough for all of them.
    if (isAsking.current) return;
    isAsking.current = true;
    const loginsBefore = logins.current;
    try {
      const next = await getJson("/api/v1/auth/me", meResponseSchema);
      // Who logged in during the question is newer than its answer.
      if (loginsBefore === logins.current) setMe(next);
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "VIE did not answer.");
    }
    isAsking.current = false;
  }, []);

  const enter = useCallback((user: User) => {
    logins.current += 1;
    setMe({ state: "logged_in", user });
    tellOtherTabs();
  }, []);

  /** On the login page nobody has a session that can end. */
  const askWhenLoggedIn = useEffectEvent(() => {
    if (me?.state === "logged_in") void askAgain();
  });

  useEffect(() => {
    const removed = new AbortController();
    const { signal } = removed;
    window.addEventListener(
      "storage",
      (event) => {
        if (isAboutAccount(event)) void askAgain();
      },
      { signal },
    );
    // "Back" can bring a page of the last person back as it was, without loading it.
    window.addEventListener(
      "pageshow",
      ({ persisted }) => {
        if (persisted) void askAgain();
      },
      { signal },
    );
    const stopListening = onLoginNeeded(() => {
      askWhenLoggedIn();
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- It is set after the answer arrives.
    void askAgain();
    return () => {
      removed.abort();
      stopListening();
    };
  }, [askAgain]);
  useRepeat(me === null && problem !== null, askAgain);

  const account = useMemo<Account>(
    () => ({ me, problem, askAgain, enter }),
    [me, problem, askAgain, enter],
  );
  return <AccountContext value={account}>{children}</AccountContext>;
}
