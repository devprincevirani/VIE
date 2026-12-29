"use client";

import { ButtonLink } from "../../ui/button";
import { Notice } from "../../ui/notice";
import { Page, PageTitle } from "../../ui/page";
import { useIsAdmin } from "./account";

/** Leaves out what a user may not do, or shows them something else. */
export function OnlyForAdmins({
  otherwise = null,
  children,
}: {
  otherwise?: React.ReactNode;
  children: React.ReactNode;
}) {
  return useIsAdmin() ? children : otherwise;
}

/** In place of a whole page. */
export function AdminNotice() {
  return (
    <Page>
      <PageTitle title="For admins" />
      <Notice className="mb-5">Only an admin can open this page.</Notice>
      <ButtonLink href="/">Analyze a photo</ButtonLink>
    </Page>
  );
}
