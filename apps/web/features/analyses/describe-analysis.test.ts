import { expect, it } from "vitest";
import { readable } from "./describe-analysis";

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
