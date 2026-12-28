import type { Metadata } from "next";
import { AnalysisPage } from "../../../features/analyses/analysis-page";
import { Page } from "../../../ui/page";

export const metadata: Metadata = {
  title: "Result | VIE",
  description: "Shows what the AI found in a photo.",
};

export default async function ResultPage({ params }: PageProps<"/analyses/[id]">) {
  const { id } = await params;
  // A new key starts from the beginning when "Try again" opens another analysis.
  return (
    <Page>
      <AnalysisPage key={id} id={id} />
    </Page>
  );
}
