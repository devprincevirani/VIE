import { SystemStatus } from "../features/status/system-status";
import { definePage } from "../kit";

export default definePage({
  path: "/status",
  title: "System status",
  description: "Shows whether each part of VIE is working, and what to do when one is not.",
  menu: { group: "Help", icon: "pulse", order: 1, name: "Status" },
  ownTitle: true,
  // It helps when nothing else works, also when nobody can log in.
  withoutLogin: true,
  blocks: [<SystemStatus />],
});
