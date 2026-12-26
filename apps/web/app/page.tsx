import type { Metadata } from "next";
import { Playground } from "../features/playground/playground";

export const metadata: Metadata = {
  title: "Analyze a photo | VIE",
  description: "Choose a photo and an AI. VIE shows what it found in the photo.",
};

export default function AnalyzePage() {
  return <Playground />;
}
