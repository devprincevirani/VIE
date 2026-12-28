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
Write the date as year-month-day. For example, 5 FEB 21 is 2021-02-05.
Write each amount as a number with a dot, such as 12.50, without the currency.
Many receipts do not print a currency. Then it is null.
Make one entry for each item. Leave out the subtotal, tax, total and payment.
If an item shows no quantity, use 1.
If you cannot read something, do not guess it.`,
    answer: group({
      shop: text("name of the shop"),
      date: text("year-month-day, such as 2021-02-05"),
      currency: text("only if a sign or code such as $ or EUR is printed next to an amount"),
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
