import type { AnalysisObject } from "@vie/contracts";
import { expect, it } from "vitest";
import { codesIn, colorsIn, findColorAttributes } from "./colors-in-words";

const [WHITE, BEIGE, BROWN, BLUE, GREY] = ["#ffffff", "#dcc8a0", "#80532f", "#2f6fd0", "#8c9196"];

it.each([
  ["grey", [GREY]],
  ["Gray", [GREY]],
  ["beige/white", [BEIGE, WHITE]],
  ["black_and_white", ["#15181a", WHITE]],
  ["dark blue", [`color-mix(in oklab, ${BLUE} 62%, #000)`]],
  ["lightBrown", [`color-mix(in oklab, ${BROWN} 55%, #fff)`]],
  // Only what comes first is the color of the object.
  ["brown with dark blue cushion", [BROWN]],
  ["brown wood, gold base", [BROWN]],
  ["#a88d72", ["#a88d72"]],
  ["#FFF", ["#fff"]],
  // The code is more exact than the name.
  ["Brown (#A88D72)", ["#a88d72"]],
  ["#ffffff / #a88d72", ["#ffffff", "#a88d72"]],
  ["none", []],
  ["multicolor patterned", []],
  // The names of colors inside other words do not count.
  ["bored in a greenhouse", []],
  ["", []],
])("finds the colors in %o", (value, colors) => {
  expect(colorsIn(value)).toEqual(colors);
});

it("does not take a number for a color", () => {
  expect(["#123", "#1234", "#12345", "room #a88d72x", "a88d72"].flatMap(codesIn)).toEqual([]);
});

it("knows which attributes are about colors", () => {
  const object = (attributes: Record<string, string>): AnalysisObject => ({
    id: "0199a3c1-2222-7aaa-8bbb-000000000002",
    label: "part",
    attributes,
    box: { x: 0, y: 0, width: 1, height: 1 },
    outline: null,
    confidence: null,
    execution_id: "0199a3c1-2222-7aaa-8bbb-000000000002",
  });
  const objects = [
    object({ state: "good", finish: "grey", paint: "#a88d72", mix: "good" }),
    object({ state: "worn", finish: "none", paint: "#d8d2cd", mix: "white" }),
    object({ state: "good", finish: "white" }),
  ];
  expect([...findColorAttributes(objects)]).toEqual(["finish", "paint"]);
});
