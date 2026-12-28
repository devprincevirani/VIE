import { analysisListSchema, statusResponseSchema } from "@vie/contracts";
import { AnalysisCard } from "../features/analyses/analysis-card";
import { Example, PartExamples } from "../features/components/part-examples";
import { cards, definePage, facts, form, list, notice } from "../kit";

/** A few are enough to see how a block looks. */
const firstAnalyses = analysisListSchema.transform(({ items }) => ({ items: items.slice(0, 4) }));
const empty = {
  text: "No photo has been analyzed yet.",
  link: { href: "/", name: "Analyze a photo" },
};

export default definePage({
  path: "/components",
  title: "Shared parts",
  description: "Every part and block that a page of VIE can use.",
  menu: { group: "Set up", icon: "blocks", order: 3, name: "Parts" },
  intro: "Every part and block that a page can use. Only developers see this page.",
  onlyInDevelopment: true,
  blocks: [
    <PartExamples />,
    <Example name="list" use="Block: rows with values from the API.">
      {list({
        from: "/api/v1/analyses",
        schema: firstAnalyses,
        columns: { ai_name: "AI", status: "State", object_count: "Objects" },
        empty,
      })}
    </Example>,
    <Example name="cards" use="Block: a card for each item from the API.">
      {cards({
        from: "/api/v1/analyses",
        schema: firstAnalyses,
        card: (analysis) => <AnalysisCard analysis={analysis} />,
        empty,
      })}
    </Example>,
    <Example name="form" use="Block: fields and a button that sends them. This one sends nothing.">
      {form({
        title: "Add a thing",
        to: "/api/v1/status",
        body: {
          safeParse: () => ({
            success: false,
            error: { issues: [{ path: ["name"], message: "This is only an example." }] },
          }),
        },
        answer: statusResponseSchema,
        fields: {
          name: { label: "Name", hint: "You can choose any name." },
          key: { label: "Key", secret: true },
          kind: { label: "Kind", options: { small: "Small", large: "Large" } },
        },
        button: "Add thing",
        done: "The thing was added.",
      })}
    </Example>,
    <Example name="facts" use="Block: a few values from the API.">
      {facts({
        from: "/api/v1/status",
        schema: statusResponseSchema,
        show: ({ status, checks }) => [
          ["Parts checked", checks.length],
          ["State", status],
        ],
        big: true,
      })}
    </Example>,
    <Example name="notice" use="Block: a message that is always there.">
      {notice({ tone: "signal", text: "VIE answers only on this computer." })}
    </Example>,
  ],
});
