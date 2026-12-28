import type { AnswerShape } from "@vie/contracts";
import { useEffect, useId, useState } from "react";
import { Notice } from "../../ui/notice";
import { fieldsIn, hintOf, kindInWords } from "./describe-template";
import { readStructure } from "./read-structure";

/** While a person types, the JSON is almost never complete. */
export const READ_AFTER_MS = 400;

/** Shows how VIE understands the example, a moment after the last key. */
export function FieldPreview({ example }: { example: string }) {
  const id = useId();
  const [understood, setUnderstood] = useState(() => readStructure(example));
  const [lastGood, setLastGood] = useState(understood.shape);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = readStructure(example);
      setUnderstood(next);
      if (next.shape) setLastGood(next.shape);
    }, READ_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [example]);

  const { problem } = understood;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="pb-1 font-semibold">
        {problem === null ? "VIE understood" : "VIE does not understand this yet"}
      </h2>
      <div role="status">
        {problem !== null && (
          <Notice tone="warn" className="mb-3">
            {problem}
          </Notice>
        )}
      </div>
      {lastGood && (
        <div
          // The old fields are only something to look back at.
          aria-hidden={problem !== null}
          className={`rounded-control bg-ground p-4 transition-opacity ${problem === null ? "" : "opacity-50"}`}
        >
          <AnswerFields shape={lastGood} />
        </div>
      )}
    </section>
  );
}

/** The whole answer as a list that everybody can read. */
export function AnswerFields({ shape }: { shape: AnswerShape }) {
  return (
    <>
      {shape.kind === "list" && (
        <p className="pb-2.5 wrap-anywhere">
          The answer is {kindInWords(shape)}
          <Hint shape={shape} />
        </p>
      )}
      <FieldList shape={shape} />
    </>
  );
}

function FieldList({ shape }: { shape: AnswerShape }) {
  const fields = fieldsIn(shape);
  if (fields.length === 0) return null;
  return (
    <ul role="list" className="grid grid-cols-1 gap-2.5">
      {fields.map((field) => (
        <li key={field.name} className="wrap-anywhere">
          <strong className="font-semibold">{field.name}</strong>{" "}
          <span className="text-ink-soft">{kindInWords(field.shape)}</span>
          <Hint shape={field.shape} />
          {fieldsIn(field.shape).length > 0 && (
            <div className="mt-2.5 border-l-2 border-edge pl-3 sm:pl-4">
              <FieldList shape={field.shape} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Hint({ shape }: { shape: AnswerShape }) {
  const hint = hintOf(shape);
  return hint === "" ? null : <span className="block text-small">{hint}</span>;
}
