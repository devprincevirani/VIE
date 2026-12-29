import type { AnswerData } from "@vie/contracts";
import { useState } from "react";
import { Card } from "../../ui/card";
import { Choice } from "../../ui/choice";
import { CheckBar } from "./check-bar";
import { fieldInWords, type NumberedObject, valueInWords } from "./describe-analysis";
import { type AttributeFilter, findUsefulFilters, matches } from "./filter-objects";
import { ObjectData } from "./object-data";
import { ObjectList } from "./object-list";
import type { Photo } from "./object-picture";
import type { Check, Checks } from "./use-checks";
import { STAYS_IN_VIEW, useChosenRow } from "./use-chosen-row";

const PARTS = [
  ["objects", "Objects"],
  ["data", "Data"],
] as const;

interface ObjectPanelProps {
  objects: NumberedObject[];
  /** null when it was deleted. */
  photo: Photo | null;
  checks: Checks;
  onCheck: (objectId: string, check: Check | null) => void;
  /** One object, or a whole group. */
  selected: readonly number[];
  /** null when there is no photo to show a box on. */
  onSelect: ((numbers: readonly number[]) => void) | null;
  filter: AttributeFilter | null;
  onFilter: (filter: AttributeFilter | null) => void;
  fileName: string;
  analysisId: string;
  /** The answer to a template. null for Renovation, which only finds objects. */
  answer: AnswerData | null;
  className?: string;
}

/** What the AI found, in words and as data. */
export function ObjectPanel({
  objects,
  photo,
  checks,
  onCheck,
  selected,
  onSelect,
  filter,
  onFilter,
  fileName,
  analysisId,
  answer,
  className = "",
}: ObjectPanelProps) {
  const [part, setPart] = useState<(typeof PARTS)[number][0]>("objects");
  const list = useChosenRow(selected);
  const shown = objects.filter(({ object }) => matches(object, filter));

  return (
    <section aria-labelledby="objects" className={className}>
      <Card className={`flex flex-col overflow-clip lg:h-full ${STAYS_IN_VIEW}`}>
        <h2 id="objects" className="sr-only">
          What the AI found
        </h2>
        <div className="grid gap-3 border-b border-line p-3.5">
          <Choice wide label="Show as" options={PARTS} value={part} onChange={setPart} />
          {part === "objects" && <Filters objects={objects} filter={filter} onFilter={onFilter} />}
        </div>
        {part === "objects" ? (
          <>
            <div
              ref={list}
              // The bar under the list stays in view on a tall phone, so the margins are larger.
              className="min-h-0 flex-1 max-lg:[@media(min-height:44rem)]:**:scroll-mb-56 lg:overflow-y-auto"
            >
              <ObjectList
                objects={shown}
                photo={photo}
                checks={checks}
                selected={selected}
                onSelect={onSelect}
              />
            </div>
            {onSelect && (
              <CheckBar
                objects={shown}
                checks={checks}
                selected={selected}
                onSelect={onSelect}
                onCheck={onCheck}
              />
            )}
          </>
        ) : (
          <ObjectData
            objects={objects}
            checks={checks}
            fileName={fileName}
            analysisId={analysisId}
            answerJson={answer && JSON.stringify(answer, null, 2)}
          />
        )}
      </Card>
    </section>
  );
}

function Filters({
  objects,
  filter,
  onFilter,
}: Pick<ObjectPanelProps, "objects" | "filter" | "onFilter">) {
  const filters = findUsefulFilters(objects.map(({ object }) => object));
  if (filters.length === 0) return null;
  // With one attribute its name says nothing new. With more, "Good" alone is not clear.
  const isClear = new Set(filters.map(({ name }) => name)).size === 1;
  return (
    <div role="group" aria-label="Show only" className="flex flex-wrap gap-1.5">
      <FilterButton
        isOn={filter === null}
        onPress={() => {
          onFilter(null);
        }}
      >
        All {objects.length}
      </FilterButton>
      {filters.map(({ name, value, count }) => (
        <FilterButton
          key={JSON.stringify([name, value])}
          isOn={filter?.name === name && filter.value === value}
          onPress={() => {
            onFilter({ name, value });
          }}
        >
          <span className={isClear ? "sr-only" : "font-normal"}>{fieldInWords(name)}: </span>
          {valueInWords(value)} {count}
        </FilterButton>
      ))}
    </div>
  );
}

function FilterButton({
  isOn,
  onPress,
  children,
}: {
  isOn: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onPress}
      className="min-h-11 cursor-pointer rounded-full border border-edge px-3.5 text-small font-semibold wrap-anywhere tabular-nums transition-colors duration-150 hover:border-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-card"
    >
      {children}
    </button>
  );
}
