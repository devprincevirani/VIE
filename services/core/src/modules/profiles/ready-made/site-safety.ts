import type { ReadyMadeProfile } from "@vie/contracts";
import { box, choice, group, list, text } from "./shapes.js";

/**
 * It asks for the color of each helmet, not for missing helmets. A small model then has to look at
 * every person, and does not invent problems. It copies examples in a hint, so there are none.
 */
export const siteSafety: ReadyMadeProfile = {
  key: "site-safety",
  name: "Site safety",
  description:
    "The helmet and vest of each person, and visible dangers. It never says who a person is.",
  task: {
    type: "extract",
    instructions: `Look at the building site in the photo.
List every person that you can see, one entry for each. Clothes that lie or hang somewhere are not a person.
For each person, mark the place first. Then look at the head: which color is the hard hat? Then look at the body: which color is the safety vest?
List a danger only if you can see it clearly and can mark its place. If you see none, return an empty list.
Never identify a person. Do not describe a face, name, age, gender or origin.`,
    answer: group({
      people: list(
        group({
          place: box("the whole person"),
          helmet: text("color of the hard hat, or none"),
          safety_vest: text("color of the safety vest, or none"),
        }),
      ),
      dangers: list(
        group({
          kind: choice("", "open_edge", "blocked_path", "loose_cable", "sharp_steel", "other"),
          risk: choice("", "low", "medium", "high"),
          place: box("only the danger, not the whole photo"),
        }),
      ),
      summary: text("one sentence about the safety of the site"),
    }),
  },
};
