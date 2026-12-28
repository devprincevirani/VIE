import type { ReadyMadeProfile } from "@vie/contracts";
import { box, choice, group, list, number, text } from "./shapes.js";

export const siteSafety: ReadyMadeProfile = {
  key: "site-safety",
  name: "Site safety",
  description: "Visible safety problems on a building site. It never says who a person is.",
  task: {
    type: "extract",
    instructions: `Look at the building site in the photo and list the safety problems that you can see.
Make one entry for each problem and mark its place. For a missing helmet or vest, mark the person.
Report a missing helmet or vest only if you can see that part of the body clearly.
If you see no problem, return an empty list.
Never identify a person. Do not describe a face, name, age, gender or origin.`,
    answer: group({
      people_count: number("visible people"),
      problems: list(
        group({
          problem: choice(
            "",
            "missing_helmet",
            "missing_vest",
            "open_edge",
            "blocked_path",
            "loose_cable",
            "other",
          ),
          risk: choice("", "low", "medium", "high"),
          place: box("the problem"),
        }),
      ),
      summary: text("one sentence about the safety of the site"),
    }),
  },
};
