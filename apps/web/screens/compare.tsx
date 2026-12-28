import { Suspense } from "react";
import { ComparePage } from "../features/analyses/compare-page";
import { definePage } from "../kit";
import { ButtonLink } from "../ui/button";
import { Loading } from "../ui/page";

export default definePage({
  path: "/compare",
  title: "Compare results",
  description: "Shows what different AIs found in the same photo.",
  intro: "What each AI found in the same photo.",
  actions: <ButtonLink href="/analyses">Back to History</ButtonLink>,
  blocks: [
    // The address is only known in the browser.
    <Suspense fallback={<Loading />}>
      <ComparePage />
    </Suspense>,
  ],
});
