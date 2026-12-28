const WAYS = [
  ['"what it is"', "Text. Your sentence tells the AI what to write there."],
  ['"low | medium | high"', "The AI picks one of these."],
  ["true", "Yes or no."],
  ["3", "A number."],
  ['"box"', "The place on the photo."],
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
              <code className="rounded-code bg-idle-band px-1.5 py-0.5 font-mono text-small text-idle-ink wrap-anywhere">
                {example}
              </code>
            </dt>
            <dd className="pt-1">{meaning}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
