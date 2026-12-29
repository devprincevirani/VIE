import { expect, it } from "vitest";
import { fieldInWords, readable, sameNameKey, valueInWords } from "./describe-analysis";

it.each([
  ["ceiling_light", "Ceiling light"],
  ["ceilingLight", "Ceiling light"],
  ["photoURLOfCar", "Photo URL of car"],
  ["wheel2Damage", "Wheel2 damage"],
  ["is it safe?", "is it safe?"],
  ["Vehicle Type", "Vehicle Type"],
  ["iPhone", "IPhone"],
  ["McDonald", "McDonald"],
  ["", ""],
])("makes the name %o readable", (name, words) => {
  expect(readable(name)).toBe(words);
});

it("writes the fields and values of a template in words", () => {
  expect(["true", "false", "very_worn", "dark blue", ""].map(valueInWords)).toEqual([
    "Yes",
    "No",
    "Very worn",
    "Dark blue",
    "",
  ]);
  expect(fieldInWords("paint.main_color")).toBe("Paint, main color");
  expect(sameNameKey("Coffee table")).toBe(sameNameKey("coffee_table"));
});
