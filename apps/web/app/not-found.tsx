import type { Metadata } from "next";
import { ButtonLink } from "../ui/button";
import { Page, PageTitle } from "../ui/page";

export const metadata: Metadata = { title: "Page not found | VIE" };

export default function NotFound() {
  return (
    <Page>
      <PageTitle
        title="This page does not exist"
        intro="The address is wrong, or the page is not there anymore."
      />
      <ButtonLink tone="solid" href="/">
        Go to the start
      </ButtonLink>
    </Page>
  );
}
