import type { AnalysisObject } from "@vie/contracts";
import { readable } from "./describe-analysis";

/** As people see them in a photo, so not as strong as the colors with the same names in CSS. */
const COLORS: Record<string, string> = {
  white: "#ffffff",
  ivory: "#fbf5df",
  cream: "#f6eac2",
  beige: "#dcc8a0",
  tan: "#c49c69",
  brown: "#80532f",
  bronze: "#94683a",
  copper: "#b86b41",
  gold: "#cfa02e",
  yellow: "#f3cd2a",
  orange: "#ee7f22",
  red: "#d0342c",
  burgundy: "#74202f",
  maroon: "#74202f",
  pink: "#ef8fb3",
  purple: "#7d46a8",
  violet: "#8458c9",
  lavender: "#bfa9df",
  navy: "#1d2e5e",
  blue: "#2f6fd0",
  turquoise: "#3fc4be",
  teal: "#1c8583",
  green: "#3f9750",
  olive: "#7b7d34",
  silver: "#c3c8cc",
  grey: "#8c9196",
  gray: "#8c9196",
  charcoal: "#3c4145",
  black: "#15181a",
};

const NAMES = new RegExp(
  `\\b(?:(dark|deep|light|pale)[\\s-]+)?(${Object.keys(COLORS).join("|")})(?:ish)?\\b`,
  "gi",
);

/** With 3, 6 or 8 signs. "#123" is more often a number than a color, so 3 need a letter. */
const CODES = /#(?:[\da-f]{6}(?:[\da-f]{2})?|(?=\d{0,2}[a-f])[\da-f]{3})(?!\w)/gi;

/** What comes after "with" or a comma is only a detail, so "brown with gold trim" is brown. */
const mainPart = (value: string): string => value.split(/,|\bwith\b/i)[0] ?? "";

/** The exact colors in a value, such as "#a88d72". */
export const codesIn = (value: string): string[] => [
  ...new Set(mainPart(value).toLowerCase().match(CODES)),
];

/**
 * The colors that a value names, such as two for "beige/white". A code is more exact than a name, so
 * "brown (#a88d72)" has only one. Empty when the value names no color.
 */
export function colorsIn(value: string): string[] {
  const codes = codesIn(value);
  if (codes.length > 0) return codes;
  const found = [...mainPart(readable(value)).matchAll(NAMES)].map(([, shade, name = ""]) => {
    const color = COLORS[name.toLowerCase()] ?? "";
    if (shade === undefined) return color;
    return /dark|deep/i.test(shade)
      ? `color-mix(in oklab, ${color} 62%, #000)`
      : `color-mix(in oklab, ${color} 55%, #fff)`;
  });
  return [...new Set(found)];
}

/** The attributes of which most values are colors. Not one with "good" and "worn". */
export function findColorAttributes(objects: AnalysisObject[]): ReadonlySet<string> {
  const values = Map.groupBy(
    objects.flatMap(({ attributes }) => Object.entries(attributes)),
    ([name]) => name,
  );
  const isAboutColors = (all: string[]) =>
    all.filter((value) => colorsIn(value).length > 0).length > all.length / 2;
  return new Set(
    [...values]
      .filter(([, entries]) => isAboutColors([...new Set(entries.map(([, value]) => value))]))
      .map(([name]) => name),
  );
}
