import type { ReadyMadeProfile } from "@vie/contracts";
import { choice, group, list, text } from "./shapes.js";

export const propertyListing: ReadyMadeProfile = {
  key: "property-listing",
  name: "Property listing",
  description: "The kind of room, its style and condition, and a short text for an advertisement.",
  task: {
    type: "extract",
    instructions: `Look at the room or building in the photo and describe it for a property listing.
List only features that a buyer or tenant cares about, such as a large window, wooden floor or fireplace. Use a few words for each, and at most 8 features.
Write a friendly and honest description of at most 2 sentences.
Use only what you can see. Do not guess the size, price, address or age.`,
    answer: group({
      room_type: choice(
        "",
        "living_room",
        "bedroom",
        "kitchen",
        "bathroom",
        "dining_room",
        "office",
        "hallway",
        "outside",
        "other",
      ),
      style: text("such as modern, classic or rustic"),
      condition: choice("", "new", "good", "worn", "needs_repair"),
      features: list(text("one feature")),
      description: text("at most 2 sentences, only what is visible"),
    }),
  },
};
