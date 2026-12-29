import type { Analysis, Image } from "@vie/contracts";
import { useState } from "react";
import { AnnotatedPhoto } from "./annotated-photo";
import { findColorAttributes } from "./colors-in-words";
import type { NumberedObject } from "./describe-analysis";
import { type AttributeFilter, arrangeGroups, findMainFilters, matches } from "./filter-objects";
import { ObjectCards } from "./object-cards";
import { CheckHint, ObjectDetails } from "./object-details";
import type { Photo } from "./object-picture";
import { readAnswer } from "./read-answer";
import { ResultSummary } from "./result-summary";
import type { Check, Checks } from "./use-checks";

/**
 * What the AI found. The photo and the details of one object stay in view, and next to them are all
 * objects as pictures. A phone has the photo at the top and the details at the bottom.
 */
export function ResultView({
  analysis,
  objects,
  image,
  photoDeleted,
  checks,
  onCheck,
}: {
  analysis: Analysis;
  objects: NumberedObject[];
  /** null when it is not there yet, or was deleted. */
  image: Image | null;
  photoDeleted: boolean;
  checks: Checks;
  onCheck: (objectId: string, check: Check | null) => void;
}) {
  const [selected, setSelected] = useState<readonly number[]>([]);
  const [pointed, setPointed] = useState<number | null>(null);
  const [filter, setFilter] = useState<AttributeFilter | null>(null);

  const isShown = ({ object }: NumberedObject) => matches(object, filter);
  const shown = objects.filter(isShown);
  const all = objects.map(({ object }) => object);
  const { groups, singles } = arrangeGroups(shown, checks);
  const summary = (
    <ResultSummary
      objects={all}
      filter={filter}
      onFilter={(next) => {
        setFilter(next);
        setSelected([]);
      }}
      aboutPhoto={readAnswer(analysis).rest}
    />
  );
  const cards = (
    <section
      aria-labelledby="objects"
      // On a phone, what gets the focus must not be under the photo or the details.
      className="max-lg:**:scroll-mb-[min(20rem,calc(58svh-11rem))] max-lg:[@media(min-height:36rem)]:**:scroll-mt-[calc(42svh+1rem)] lg:**:scroll-my-5"
    >
      <h2 id="objects" className="sr-only">
        What the AI found
      </h2>
      <ObjectCards
        objects={shown}
        photo={photoOf(image)}
        checks={checks}
        mainAttribute={findMainFilters(all)[0]?.name}
        aboutColors={findColorAttributes(all)}
        selected={selected}
        pointed={pointed}
        onPoint={setPointed}
        onSelect={photoDeleted ? null : setSelected}
      />
    </section>
  );
  if (photoDeleted) {
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="lg:order-last">{summary}</div>
        {cards}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5 xl:grid-cols-[minmax(0,1fr)_25.5rem]">
      <div className="contents lg:sticky lg:top-5 lg:grid lg:gap-3">
        {image && (
          <div className="bg-ground max-lg:pb-2 max-lg:[@media(min-height:36rem)]:sticky max-lg:[@media(min-height:36rem)]:top-0 max-lg:[@media(min-height:36rem)]:z-3">
            <AnnotatedPhoto
              image={image}
              objects={objects}
              isWaiting={false}
              selected={selected}
              pointed={pointed}
              onPoint={setPointed}
              isShown={isShown}
              checks={checks}
              onSelect={setSelected}
            />
          </div>
        )}
        <ObjectDetails
          objects={[...groups.flat(), ...singles]}
          checks={checks}
          selected={selected}
          onSelect={setSelected}
          onCheck={onCheck}
        />
      </div>
      <div className="grid min-w-0 gap-4">
        {summary}
        {cards}
        <CheckHint className="lg:hidden" />
      </div>
    </div>
  );
}

const photoOf = (image: Image | null): Photo | null =>
  image?.display_url && image.width && image.height
    ? { address: image.display_url, ratio: image.width / image.height }
    : null;
