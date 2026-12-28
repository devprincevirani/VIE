import type { AnswerShape } from "@vie/contracts";
import { useEffect, useId, useState } from "react";
import { Notice } from "../../ui/notice";
import { fieldsIn, hintOf, kindInWords } from "./describe-template";
import type { readStructure } from "./read-structure";

/** While a person types, the JSON is almost never complete. */
export const READ_AFTER_MS = 400;

/** Shows how VIE understands the JSON, a moment after the last key. */
export function FieldPreview({ read }: { read: ReturnType<typeof readStructure> }) {
  const id = useId();
  const [understood, setUnderstood] = useState(read);

  useEffect(() => {
    const timer = setTimeout(() => {
      setUnderstood(read);
    }, READ_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [read]);

  const { shape, problem } = understood;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="pb-1 font-semibold">
        {problem === null ? "VIE understood" : "VIE does not understand this yet"}
      </h2>
      <div role="status">{problem !== null && <Notice tone="warn">{problem}</Notice>}</div>
      {shape && (
        <div className="rounded-control bg-ground p-4">
          <AnswerFields shape={shape} />
        </div>
      )}
    </section>
  );
}

/** The whole answer as a list that everybody can read. */
export function AnswerFields({ shape }: { shape: AnswerShape }) {
  const isList = shape.kind === "list";
  return (
    <>
      {(isList || shape.hint !== "") && (
        <p className="pb-2.5 wrap-anywhere">
          {isList && `The answer is ${kindInWords(shape)}`}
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
