import type { ReadyMadeProfile } from "@vie/contracts";
import { box, choice, group, list, text, yesNo } from "./shapes.js";

export const vehicleDamage: ReadyMadeProfile = {
  key: "vehicle-damage",
  name: "Vehicle damage",
  description: "Each damaged part of a vehicle, how bad it is and where it is on the photo.",
  task: {
    type: "extract",
    instructions: `Look at the vehicle in the photo and list its damage.
Make one entry for each damaged part. Mark only the damaged area, not the whole vehicle.
Dirt, shadows and reflections are not damage.
minor means only the surface, such as a scratch. moderate means a part is bent or cracked. severe means a part is broken, crushed or missing.
If you see no damage, return an empty list.
Report only what you can see. Do not guess about hidden damage.`,
    answer: group({
      vehicle_type: choice("", "car", "van", "truck", "bus", "motorcycle", "bicycle", "other"),
      color: text("main color of the vehicle"),
      damages: list(
        group({
          part: text("damaged part, such as front bumper"),
          kind: choice("", "scratch", "dent", "crack", "broken", "missing", "rust", "other"),
          severity: choice("", "minor", "moderate", "severe"),
          place: box("the damaged area"),
        }),
      ),
      looks_drivable: yesNo("does it look like it can still drive"),
    }),
  },
};
