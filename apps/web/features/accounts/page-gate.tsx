"use client";

import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect } from "react";
import type { PageRule } from "../../kit/screens";
import { Button, ButtonLink } from "../../ui/button";
import { Loading, Page, PageTitle } from "../../ui/page";
import { useAccount } from "./account";
import { AdminNotice } from "./only-for-admins";
import { addressFor, decide } from "./where-to-go";

/** Shows a page only to a person who may open it. Nothing of it is drawn before that is known. */
export function PageGate({
  rules,
  children,
}: {
  rules: Record<string, PageRule>;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const { me, problem, askAgain } = useAccount();
  const rule = rules[path];
  const decision = decide(me, path, rule);

  useEffect(() => {
    if (decision === "page" || decision === "wait" || decision === "admin_notice") return;
    router.replace(addressFor(decision, window.location));
  }, [decision, path, router]);

  if (decision === "page") {
    // Another person starts with new pages. The status does not start again when VIE knows who it is.
    const person = me?.state === "logged_in" && rule !== "without_login" ? me.user.id : "";
    return <Fragment key={person}>{children}</Fragment>;
  }
  if (decision === "admin_notice") return <AdminNotice />;
  if (decision === "wait" && problem !== null) {
    return (
      <Page>
        <div role="alert">
          <PageTitle title="VIE is not ready" intro={`${problem} Trying again.`} tone="bad" />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <ButtonLink tone="solid" icon="pulse" href="/status">
            Open Status
          </ButtonLink>
          <Button onClick={() => void askAgain()}>Try again</Button>
        </div>
      </Page>
    );
  }
  return (
    <Page>
      <Loading />
    </Page>
  );
}
