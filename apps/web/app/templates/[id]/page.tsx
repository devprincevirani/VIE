import type { Metadata } from "next";
import { AdminNotice, OnlyForAdmins } from "../../../features/accounts/only-for-admins";
import { ChangeTemplate } from "../../../features/templates/change-template";
import { ScreenAt } from "../../../kit/screen-view";
import { findScreen } from "../../../kit/screens";
import { Page } from "../../../ui/page";

/** Next.js looks here first, also for the address of the page file "new-template". */
const NEW = "new";
const NEW_PATH = "/templates/new";

export async function generateMetadata({
  params,
}: PageProps<"/templates/[id]">): Promise<Metadata> {
  const screen = (await params).id === NEW ? findScreen(NEW_PATH) : undefined;
  return {
    title: `${screen?.title ?? "Change template"} | VIE`,
    description: screen?.description ?? "Change what VIE looks for, and go back to older versions.",
  };
}

export default async function TemplatePage({ params }: PageProps<"/templates/[id]">) {
  const { id } = await params;
  if (id === NEW) return <ScreenAt path={NEW_PATH} />;
  return (
    <OnlyForAdmins otherwise={<AdminNotice />}>
      <Page>
        <ChangeTemplate key={id} id={id} />
      </Page>
    </OnlyForAdmins>
  );
}
