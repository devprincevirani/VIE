import { Playground } from "../features/playground/playground";
import { definePage } from "../kit";

export default definePage({
  path: "/",
  title: "Analyze a photo",
  description: "Choose a photo, what to look for and an AI. VIE shows what it found in the photo.",
  menu: { group: "Photos", icon: "photo", order: 1, name: "Analyze" },
  ownTitle: true,
  blocks: [<Playground />],
});
