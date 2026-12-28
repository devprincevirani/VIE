import type { NumberedObject } from "./describe-analysis";
import type { Checks } from "./use-checks";

/**
 * One line for each object. The names of the columns are the places of the values in the JSON. What a
 * person checked comes last, apart from the answer of the AI.
 */
export function makeCsv(
  objects: Pick<NumberedObject, "number" | "object">[],
  checks: Checks = new Map(),
): string {
  const hasChecks = objects.some(({ object }) => checks.has(object.id));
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
      ...(hasChecks ? ["check", "corrected_label"] : []),
    ],
    ...objects.map(({ number, object: { id, label, attributes, box, confidence } }) => [
      number,
      label,
      // A person can also call a field "constructor", which every object seems to have.
      ...names.map((name) => (Object.hasOwn(attributes, name) ? (attributes[name] ?? "") : "")),
      box.x,
      box.y,
      box.width,
      box.height,
      confidence ?? "",
      ...(hasChecks ? [checks.get(id)?.verdict ?? "", checks.get(id)?.label ?? ""] : []),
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
