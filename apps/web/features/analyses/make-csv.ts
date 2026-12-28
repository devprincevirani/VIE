import type { NumberedObject } from "./describe-analysis";

/** One line for each object. The names of the columns are the places of the values in the JSON. */
export function makeCsv(objects: Pick<NumberedObject, "number" | "object">[]): string {
  const names = [
    ...new Set(objects.flatMap(({ object }) => Object.keys(object.attributes))),
  ].toSorted();
  const lines = [
    [
      "number",
      "label",
      ...names.map((name) => `attributes.${name}`),
      "box.x",
      "box.y",
      "box.width",
      "box.height",
      "confidence",
    ],
    ...objects.map(({ number, object: { label, attributes, box, confidence } }) => [
      number,
      label,
      // A person can also call a field "constructor", which every object seems to have.
      ...names.map((name) => (Object.hasOwn(attributes, name) ? (attributes[name] ?? "") : "")),
      box.x,
      box.y,
      box.width,
      box.height,
      confidence ?? "",
    ]),
  ];
  return lines.map((cells) => `${cells.map(toCell).join(",")}\r\n`).join("");
}

function toCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  // A spreadsheet runs text that begins like this as a formula. The AI wrote it, so nobody checked it.
  const isNumber = /^-?\d+(\.\d+)?$/.test(value);
  const text = /^[=+\-@\t\r\n]/.test(value) && !isNumber ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
