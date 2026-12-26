import type { Metadata } from "next";
import { AiModelsPage } from "../../features/ai-models/ai-models-page";

export const metadata: Metadata = {
  title: "AI models | VIE",
  description: "Add an AI from any platform, and choose which one looks at your photos.",
};

export default function Page() {
  return <AiModelsPage />;
}
