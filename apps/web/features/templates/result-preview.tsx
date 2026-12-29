import { type AnswerShape, answerSchema, type Image } from "@vie/contracts";
import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { AnnotatedPhoto } from "../analyses/annotated-photo";
import { AnswerView } from "../analyses/answer-view";
import { findColorAttributes } from "../analyses/colors-in-words";
import { nameInWords, type NumberedObject } from "../analyses/describe-analysis";
import {
  type AttributeFilter,
  arrangeGroups,
  findMainFilters,
  matches,
} from "../analyses/filter-objects";
import { ObjectCards } from "../analyses/object-cards";
import { Attributes, ObjectNumber } from "../analyses/object-details";
import { readAnswer } from "../analyses/read-answer";
import { ResultSummary } from "../analyses/result-summary";
import type { Checks } from "../analyses/use-checks";
import { Card } from "../../ui/card";
import type { Answer } from "./answer-draft";
import { Code } from "./code";
import { kindInWords } from "./describe-template";
import { READ_AFTER_MS } from "./field-preview";
import { writeExample } from "./read-structure";
import { drawPicture, PICTURE } from "./sample-picture";
import { type Example, makeExample, type Tip } from "./where-fields-go";

const NO_CHECKS: Checks = new Map();

/**
 * How the result of this template will look, before there is a photo. The values are made up, but all
 * parts are the ones of the real page, so what looks wrong here is also wrong there.
 */
export function ResultPreview({
  shape,
  view,
}: {
  /** null while the JSON has a mistake. */
  shape: AnswerShape | null;
  /** How the person writes the answer. The tips say it the same way. */
  view: Answer["view"];
}) {
  const id = useId();
  const good = useMemo(
    () => (shape && answerSchema.safeParse(shape).success ? shape : null),
    [shape],
  );
  /** The last one without a mistake. */
  const [shown, setShown] = useState(good);
  const example = useMemo(() => shown && makeExample(shown), [shown]);

  useEffect(() => {
    if (!good) return;
    const timer = setTimeout(() => {
      setShown(good);
    }, READ_AFTER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [good]);

  return (
    <Card
      role="region"
      aria-labelledby={id}
      className="grid grid-cols-1 gap-5 p-5 sm:p-7"
      onKeyDown={(event) => {
        // Enter in a control of the 3D view would save the template.
        if (event.key === "Enter" && event.target instanceof HTMLInputElement)
          event.preventDefault();
      }}
    >
      <div>
        <h2 id={id} className="font-semibold">
          How the result will look
        </h2>
        <p className="text-small text-ink-soft">
          {example === null
            ? "It is here when the answer has no mistakes."
            : good
              ? "An example with made-up values. No photo and no AI is used."
              : "This is the last version without a mistake."}
        </p>
      </div>
      {example && (
        <>
          <ExampleResult example={example} />
          <WhereFieldsGo example={example} />
          {example.tips.length > 0 && <Tips tips={example.tips} view={view} />}
        </>
      )}
    </Card>
  );
}

/** Drawn again only for another example, and not for every key that a person presses. */
const ExampleResult = memo(function ExampleResult({
  example: { result, objects },
}: {
  example: Example;
}) {
  return (
    <div className="@container rounded-panel bg-ground p-2.5 max-sm:-mx-2.5 sm:p-4">
      {objects.length > 0 ? (
        <ExampleObjects objects={objects} aboutPhoto={readAnswer(result).rest} />
      ) : (
        <Card className="p-4">
          <AnswerView data={result.data} />
        </Card>
      )}
    </div>
  );
});

function ExampleObjects({
  objects,
  aboutPhoto,
}: {
  objects: NumberedObject[];
  aboutPhoto: ReturnType<typeof readAnswer>["rest"];
}) {
  const [chosen, setChosen] = useState<readonly number[]>([]);
  const [pointed, setPointed] = useState<number | null>(null);
  const [chosenFilter, setFilter] = useState<AttributeFilter | null>(null);
  const details = useRef<HTMLDivElement>(null);
  const image = useMemo(() => pictureOf(objects), [objects]);

  const all = objects.map(({ object }) => object);
  // The fields can change after a choice, and then nothing may be left of it.
  const filter = all.some((object) => matches(object, chosenFilter)) ? chosenFilter : null;
  const selected = chosen.filter((number) => number <= objects.length);
  const isShown = ({ object }: NumberedObject) => matches(object, filter);
  const shown = objects.filter(isShown);
  const { groups, singles } = arrangeGroups(shown, NO_CHECKS);
  const first = [...groups.flat(), ...singles][0];
  const current = objects.find(({ number }) => number === selected[0]) ?? first;
  return (
    <div className="grid grid-cols-1 gap-4 @min-[44rem]:grid-cols-[minmax(0,1fr)_18rem] @min-[44rem]:items-start @min-[60rem]:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="grid min-w-0 grid-cols-1 gap-3 @min-[44rem]:sticky @min-[44rem]:top-5">
        <AnnotatedPhoto
          image={image}
          alt="A drawing in place of a photo"
          objects={objects}
          isWaiting={false}
          selected={selected}
          pointed={pointed}
          onPoint={setPointed}
          isShown={isShown}
          checks={NO_CHECKS}
          onSelect={setChosen}
        />
        {current && (
          <div
            ref={details}
            className="grid scroll-my-5 grid-cols-1 gap-3 rounded-panel bg-card p-4"
          >
            <h3 className="flex items-center gap-2.5 text-lead leading-tight font-bold wrap-anywhere">
              <ObjectNumber item={current} /> {nameInWords(current.object.label)}
            </h3>
            <Attributes item={current} objects={objects} />
          </div>
        )}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-4">
        <ResultSummary
          objects={all}
          filter={filter}
          onFilter={(next) => {
            setFilter(next);
            setChosen([]);
          }}
          aboutPhoto={aboutPhoto}
        />
        <ObjectCards
          objects={shown}
          photo={{ address: image.display_url ?? "", ratio: PICTURE.width / PICTURE.height }}
          checks={NO_CHECKS}
          mainAttribute={findMainFilters(all)[0]?.name}
          aboutColors={findColorAttributes(all)}
          selected={selected}
          pointed={pointed}
          follows={false}
          onPoint={setPointed}
          onSelect={(numbers) => {
            setChosen(numbers);
            // On a phone they are above the cards. On the page of a result they always stay in view.
            details.current?.scrollIntoView({ block: "nearest" });
          }}
        />
      </div>
    </div>
  );
}

const pictureOf = (objects: NumberedObject[]): Image => ({
  id: "example",
  status: "ready",
  file_name: "example.svg",
  ...PICTURE,
  rejected_reason: null,
  display_url: drawPicture(objects),
  thumbnail_url: null,
  created_at: "",
});

const WhereFieldsGo = memo(function WhereFieldsGo({
  example: { places, objects },
}: {
  example: Example;
}) {
  const id = useId();
  if (places.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="font-semibold">
        Where each field goes
      </h3>
      {objects.length > 0 && (
        <p className="text-small text-ink-soft">
          The bar and the Filter menu are only there when the things in a photo differ.
        </p>
      )}
      <dl className="grid grid-cols-1 pt-2">
        {places.map(({ fields, place }) => (
          <div
            key={place}
            className="grid grid-cols-1 gap-x-6 gap-y-1 border-t border-line py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
          >
            <dt className="flex flex-wrap items-start gap-1.5">
              {fields.map((field) => (
                <Code key={field}>{field}</Code>
              ))}
            </dt>
            <dd>{place}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
});

function Tips({ tips, view }: { tips: Tip[]; view: Answer["view"] }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="pb-2 font-semibold">
        To show more
      </h3>
      <ul role="list" className="grid grid-cols-1 gap-2.5">
        {tips.map(({ text, add }) => (
          <li key={text} className="rounded-control bg-idle-band p-4 text-idle-ink wrap-anywhere">
            {text}
            {add && (
              <span className="block pt-1.5">
                {view === "json" ? (
                  <code className="font-mono text-small font-semibold">
                    {JSON.stringify(add.name)}: {writeExample(add.shape)}
                  </code>
                ) : (
                  <>
                    <strong className="font-semibold">{add.name}</strong>, {kindInWords(add.shape)}
                  </>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
