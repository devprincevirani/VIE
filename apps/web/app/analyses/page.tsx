import type { Metadata } from "next";
import { HistoryPage } from "../../features/analyses/history-page";

export const metadata: Metadata = {
  title: "History | VIE",
  description: "Every photo that VIE has analyzed.",
};

export default function Page() {
  return <HistoryPage />;
}
