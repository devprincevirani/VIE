import type { Metadata } from "next";
import { SystemStatus } from "../../features/status/system-status";

export const metadata: Metadata = {
  title: "System status | VIE",
  description: "Shows whether each part of VIE is working, and what to do when one is not.",
};

export default function StatusPage() {
  return <SystemStatus />;
}
