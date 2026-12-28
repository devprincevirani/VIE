import type { ReadyMadeProfile } from "@vie/contracts";
import { box, choice, group, list, number, text } from "./shapes.js";

export const shopShelf: ReadyMadeProfile = {
  key: "shop-shelf",
  name: "Shop shelf",
  description: "The products on a shelf, how many there are, and the empty spaces.",
  task: {
    type: "extract",
    instructions: `Look at the shop shelf in the photo and list its products.
Make one entry for each different product, not for each piece. List at most 20 products, the largest first.
Use the name on the package. If you cannot read it, describe the product in a few words.
Count only the pieces that you can see at the front.
An empty space is a gap where a product is missing.`,
    answer: group({
      products: list(
        group({
          name: text("brand and product"),
          count: number("visible pieces at the front"),
          place: box("all pieces of this product"),
        }),
      ),
      empty_spaces: number("how many gaps, 0 if there are none"),
      shelf_state: choice("", "full", "partly_empty", "almost_empty", "empty"),
    }),
  },
};
