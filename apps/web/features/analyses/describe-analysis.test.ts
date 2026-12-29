import { expect, it } from "vitest";
import {
  certaintyIn,
  fieldInWords,
  nameInWords,
  readable,
  sameNameKey,
  valueInWords,
} from "./describe-analysis";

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
  expect(["light fixture", "true"].map(nameInWords)).toEqual(["Light fixture", "True"]);
});

it.each([
  ["confidence", "0.9", 0.9],
  ["room_type_confidence", "0", 0],
  ["Probability", "1", 1],
  ["confidence", "90", null],
  ["confidence", "high", null],
  ["confidence", "", null],
  ["width", "0.9", null],
])("reads how sure the AI is from %s %s", (name, value, share) => {
  expect(certaintyIn(name, value)).toBe(share);
});
