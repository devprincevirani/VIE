import type { Metadata } from "next";
import { AnalysisPage } from "../../../features/analyses/analysis-page";

export const metadata: Metadata = {
  title: "Result | VIE",
  description: "Shows what the AI found in a photo.",
};

export default async function Page({ params }: PageProps<"/analyses/[id]">) {
  const { id } = await params;
  // A new key starts from the beginning when "Try again" opens another analysis.
  return <AnalysisPage key={id} id={id} />;
}
