import { Code } from "./code";

const WAYS = [
  [
    '"what it is"',
    "Text. Your sentence tells the AI what to write there. The first text of a thing is its name on the photo.",
  ],
  [
    '"low | medium | high"',
    "The AI picks one of these. With 2 to 5 choices, you get a bar with buttons.",
  ],
  ["true", "Yes or no."],
  ["3", "A number."],
  [
    '"number: from 0 to 1"',
    "How sure the AI is. It is a small bar with a percentage when the name of the field has “confidence” in it.",
  ],
  [
    '"hex code of the main color"',
    "An exact color, such as #8b5e3c. It has a square in that color next to it.",
  ],
  ['"box"', "The place on the photo. The thing gets marks there, and a card with its picture."],
  ['["box"]', "Several places of the same thing. Name this field “places”."],
  ["[ … ]", "A list. Write one item, and the AI adds as many as it finds."],
  ["{ … }", "Fields that belong together."],
] as const;

/** Everything a person can write in the example. */
export function ExampleHelp() {
  return (
    <details className="pt-1">
      <summary className="min-h-11 cursor-pointer rounded-code py-2.5 font-semibold">
        What can I write here?
      </summary>
      <dl className="grid grid-cols-1 gap-3 pt-1 pb-2">
        {WAYS.map(([example, meaning]) => (
          <div key={example}>
            <dt>
              <Code>{example}</Code>
            </dt>
            <dd className="pt-1">{meaning}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
