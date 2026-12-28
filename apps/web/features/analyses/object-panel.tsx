import { useEffect, useRef, useState } from "react";
import { Card } from "../../ui/card";
import { Choice } from "../../ui/choice";
import { CheckBar } from "./check-bar";
import { type NumberedObject, readable } from "./describe-analysis";
import { type AttributeFilter, findFilters, matches } from "./filter-objects";
import { ObjectData } from "./object-data";
import { ObjectList } from "./object-list";
import type { Photo } from "./object-picture";
import type { Check, Checks } from "./use-checks";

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
  className = "",
}: ObjectPanelProps) {
  const [part, setPart] = useState<(typeof PARTS)[number][0]>("objects");
  const list = useRef<HTMLDivElement>(null);
  const shown = objects.filter(({ object }) => matches(object, filter));

  // A choice on the photo is also visible in the list, when the list scrolls by itself.
  useEffect(() => {
    const chosen = list.current?.querySelector('[aria-pressed="true"]');
    const row = chosen?.getBoundingClientRect();
    const area = list.current?.getBoundingClientRect();
    if (!list.current || !row || !area) return;
    // The title of a group stays at the top, and covers a row there.
    const top = area.top + (chosen?.matches("[data-row]") ? row.height : 0);
    if (row.top < top || row.bottom > area.bottom) {
      list.current.scrollTop += row.top - area.top - (area.height - row.height) / 2;
    }
  }, [selected]);

  return (
    <section aria-labelledby="objects" className={className}>
      <Card className="flex flex-col overflow-clip lg:h-full">
        <h2 id="objects" className="sr-only">
          What the AI found
        </h2>
        <div className="grid gap-3 border-b border-line p-3.5">
          <Choice wide label="Show as" options={PARTS} value={part} onChange={setPart} />
          {part === "objects" && <Filters objects={objects} filter={filter} onFilter={onFilter} />}
        </div>
        {part === "objects" ? (
          <>
            <div ref={list} className="min-h-0 flex-1 lg:overflow-y-auto">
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
  const filters = findFilters(objects.map(({ object }) => object));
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
          <span className={isClear ? "sr-only" : "font-normal"}>{readable(name)}: </span>
          {readable(value)} {count}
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
