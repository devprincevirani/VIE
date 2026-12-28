import { analysisListSchema } from "@vie/contracts";
import { dayOf, isWaiting } from "../features/analyses/describe-analysis";
import { PhotoHistory } from "../features/analyses/photo-history";
import { cards, definePage } from "../kit";
import { ButtonLink } from "../ui/button";

export default definePage({
  path: "/analyses",
  title: "History",
  description: "Every photo that VIE has analyzed.",
  menu: { group: "Photos", icon: "grid", order: 2 },
  intro: "Every analyzed photo, newest first.",
  actions: (
    <ButtonLink tone="solid" icon="plus" href="/">
      New photo
    </ButtonLink>
  ),
  blocks: [
    cards({
      from: "/api/v1/analyses",
      schema: analysisListSchema,
      cardsOf: (analyses) => <PhotoHistory analyses={analyses} />,
      groupBy: dayOf,
      canChange: isWaiting,
      empty: {
        text: "No photo has been analyzed yet.",
        link: { href: "/", name: "Analyze a photo" },
      },
    }),
  ],
});
