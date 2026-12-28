import { SystemStatus } from "../features/status/system-status";
import { definePage } from "../kit";

export default definePage({
  path: "/status",
  title: "System status",
  description: "Shows whether each part of VIE is working, and what to do when one is not.",
  menu: { group: "Set up", icon: "pulse", order: 3, name: "Status" },
  ownTitle: true,
  blocks: [<SystemStatus />],
});
