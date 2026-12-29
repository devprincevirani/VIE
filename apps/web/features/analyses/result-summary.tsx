import type { AnalysisObject, AnswerData } from "@vie/contracts";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Dropdown } from "../../ui/dropdown";
import { ShareBar } from "../../ui/share-bar";
import { AnswerView } from "./answer-view";
import { colorsIn, findColorAttributes } from "./colors-in-words";
import { fieldInWords, valueInWords } from "./describe-analysis";
import { type AttributeFilter, findMainFilters, findUsefulFilters } from "./filter-objects";
import { ValueInWords } from "./value-in-words";

interface ResultSummaryProps {
  objects: AnalysisObject[];
  filter: AttributeFilter | null;
  onFilter: (filter: AttributeFilter | null) => void;
  /** What the answer says about the whole photo. null for Renovation, which only finds objects. */
  aboutPhoto: AnswerData | null;
}

/** All objects at once: how many are worn, and what else the AI says about the photo. */
export function ResultSummary({ objects, filter, onFilter, aboutPhoto }: ResultSummaryProps) {
  const main = findMainFilters(objects);
  const filters = findUsefulFilters(objects);
  if (filters.length === 0 && aboutPhoto === null) return null;
  return (
    <Card className="grid gap-4 p-4">
      {filters.length > 0 && (
        <section aria-label="Overview" className="grid gap-3">
          <Filters all={filters} main={main} {...{ objects, filter, onFilter }} />
        </section>
      )}
      {aboutPhoto && (
        <section
          aria-labelledby="about"
          className={filters.length > 0 ? "border-t border-line pt-3.5" : ""}
        >
          <h2 id="about" className="pb-1.5 font-semibold">
            About the photo
          </h2>
          <AnswerView data={aboutPhoto} />
        </section>
      )}
    </Card>
  );
}

type Counted = ReturnType<typeof findUsefulFilters>;

function Filters({
  objects,
  all,
  main,
  filter,
  onFilter,
}: Omit<ResultSummaryProps, "aboutPhoto"> & { all: Counted; main: Counted }) {
  const isOn = ({ name, value }: AttributeFilter) =>
    filter?.name === name && filter.value === value;
  const mainName = main[0]?.name;
  const aboutColors = findColorAttributes(objects);
  /** The bar does not show it, so the button of the menu does. */
  const isOther = filter !== null && filter.name !== mainName;
  // The bar has its own buttons. The menu is only for what the bar does not have.
  const hasMenu = all.some(({ name }) => name !== mainName);
  const groups = [...Map.groupBy(all, ({ name }) => name)].map(([field, values]) => ({
    title: fieldInWords(field),
    options: values.map(({ name, value, count }) => ({
      key: value,
      name: <ValueInWords value={value} isColor={aboutColors.has(name)} />,
      count,
      isOn: isOn({ name, value }),
      onChoose: () => {
        onFilter({ name, value });
      },
    })),
  }));
  const everything = {
    key: "all",
    name: "All objects",
    count: objects.length,
    isOn: filter === null,
    onChoose: () => {
      onFilter(null);
    },
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 font-semibold wrap-anywhere">
          {mainName === undefined ? "Objects" : fieldInWords(mainName)}
        </h2>
        <div className="flex min-w-0 gap-2">
          {hasMenu && (
            <Dropdown
              icon="filter"
              align="right"
              groups={[{ title: null, options: [everything] }, ...groups]}
              isOn={isOther}
            >
              {!isOther ? (
                "Filter"
              ) : (
                <>
                  <span className="sr-only">Filter,</span> {fieldInWords(filter.name)}:{" "}
                  <ValueInWords value={filter.value} isColor={aboutColors.has(filter.name)} />
                </>
              )}
            </Dropdown>
          )}
          {filter !== null && (
            <Button
              size="icon"
              icon="cross"
              aria-label="Clear the filter"
              onClick={({ currentTarget }) => {
                onFilter(null);
                // This button goes away, so the focus moves to the next one that stays.
                const section = currentTarget.closest("section");
                const buttons = [...(section?.querySelectorAll("button") ?? [])];
                buttons.find((button) => button !== currentTarget)?.focus();
              }}
            />
          )}
        </div>
      </div>
      {mainName !== undefined && (
        <ShareBar
          label={`Show only one ${fieldInWords(mainName).toLowerCase()}`}
          parts={main.map(({ name, value, count }) => ({
            key: value,
            name: valueInWords(value),
            count,
            colors: aboutColors.has(name) ? colorsIn(value) : undefined,
            isOn: isOn({ name, value }),
            onPress: () => {
              onFilter(isOn({ name, value }) ? null : { name, value });
            },
          }))}
        />
      )}
    </>
  );
}
