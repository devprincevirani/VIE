import type { ReadyMadeProfile } from "@vie/contracts";
import { group, list, number, text } from "./shapes.js";

export const receipt: ReadyMadeProfile = {
  key: "receipt",
  name: "Receipt",
  description: "The shop, the date, the total and each item on a receipt.",
  task: {
    type: "extract",
    instructions: `Read the receipt in the photo.
Copy names exactly as they are printed. Do not translate them.
Write each amount as a number with a dot, such as 12.50, without the currency.
Make one entry for each item, in the order of the receipt. Leave out lines for the subtotal, tax, total and payment.
If an item shows no quantity, use 1.
If you cannot read something, do not guess it.`,
    answer: group({
      shop: text("name of the shop"),
      date: text("as YYYY-MM-DD"),
      currency: text("3 letters, such as EUR"),
      total: number("the amount to pay"),
      items: list(
        group({
          name: text("as printed"),
          quantity: number(),
          price: number("for the whole line"),
        }),
      ),
    }),
  },
};
