import type { AnalysisObject } from "@vie/contracts";
import { expect, it } from "vitest";
import { makeCsv } from "./make-csv";

const object = (
  label: string,
  attributes: Record<string, string> = {},
  confidence: number | null = null,
): AnalysisObject => ({
  id: "0199a3c1-2222-7aaa-8bbb-000000000002",
  label,
  attributes,
  box: { x: 0.1, y: 0.25, width: 0.5, height: 0.0625 },
  outline: null,
  confidence,
  execution_id: "0199a3c1-2222-7aaa-8bbb-000000000002",
});
const csv = (...objects: AnalysisObject[]) =>
  makeCsv(objects.map((item, index) => ({ number: index + 1, object: item }))).split("\r\n");

it("has a column for every attribute that any object has", () => {
  expect(csv(object("door", { state: "worn" }), object("wall", { color: "red" }, 0.9))).toEqual([
    "number,label,attributes.color,attributes.state,box.x,box.y,box.width,box.height,confidence",
    "1,door,,worn,0.1,0.25,0.5,0.0625,",
    "2,wall,red,,0.1,0.25,0.5,0.0625,0.9",
    "",
  ]);
});

it("keeps quotes, commas and new lines inside their cell", () => {
  const [, line] = csv(object('a "big", old door', { note: "wide, low" }));
  expect(line).toBe('1,"a ""big"", old door","wide, low",0.1,0.25,0.5,0.0625,');
  expect(makeCsv([{ number: 1, object: object("two\nlines") }])).toContain('1,"two\nlines",0.1');
});

it("never gives a spreadsheet something that runs as a formula", () => {
  for (const start of ["=", "+", "-", "@", "\t="]) {
    const [, line] = csv(object(`${start}SUM(A1)`));
    expect(line).toMatch(new RegExp(`^1,'\\${start.charAt(0)}`));
  }
  // The quotes of the cell do not hide it.
  const [, line] = csv(object('=HYPERLINK("http://example.com","Open")'));
  expect(line).toMatch(/^1,"'=HYPERLINK\(""http/);
});

it("keeps negative numbers, and knows a field that every object seems to have", () => {
  const attributes = { constructor: "-5", formula: "-5+1" };
  const lines = csv(object("a"), object("b", attributes));
  expect(lines[1]).not.toContain("function");
  expect(lines[2]).toContain(",-5,");
  expect(lines[2]).toContain("'-5+1");
});

it("adds what a person checked, only when something was checked", () => {
  const objects = ["one", "two", "three"].map((id, index) => ({
    number: index + 1,
    object: { ...object("door"), id },
  }));
  const checked = new Map([
    ["one", { verdict: "wrong", label: "=window" }],
    ["two", { verdict: "right" }],
  ] as const);
  const [head, ...lines] = makeCsv(objects, checked).split("\r\n");
  expect(head).toMatch(/,confidence,check,corrected_label$/);
  expect(lines).toEqual([
    "1,door,0.1,0.25,0.5,0.0625,,wrong,'=window",
    "2,door,0.1,0.25,0.5,0.0625,,right,",
    "3,door,0.1,0.25,0.5,0.0625,,,",
    "",
  ]);
  // A check of an object that is not in this result changes nothing.
  const other = new Map([["four", { verdict: "right" }]] as const);
  expect(makeCsv(objects, other)).toBe(makeCsv(objects));
});
