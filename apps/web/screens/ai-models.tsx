import { AiModelsPage } from "../features/ai-models/ai-models-page";
import { definePage } from "../kit";

export default definePage({
  path: "/ai-models",
  title: "AI models",
  description: "Add an AI from any platform, and choose which one looks at your photos.",
  menu: { group: "Set up", icon: "chip", order: 1 },
  ownTitle: true,
  forAdmins: true,
  blocks: [<AiModelsPage />],
});
