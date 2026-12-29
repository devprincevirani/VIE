import { useEffect, useRef } from "react";
import { Icon } from "../../ui/icon";
import { pointing } from "./annotated-photo";
import { fieldInWords, nameInWords, type NumberedObject, readable } from "./describe-analysis";
import { arrangeGroups, valueOnCard } from "./filter-objects";
import { cutPicture, type Photo } from "./object-picture";
import { type Check, type Checks, nameOf } from "./use-checks";
import { ValueInWords } from "./value-in-words";

interface ObjectCardsProps {
  objects: NumberedObject[];
  /** null when it was deleted, or not there yet. */
  photo: Photo | null;
  checks: Checks;
  /** The attribute that the page shows first. */
  mainAttribute: string | undefined;
  /** The attributes that are colors. */
  aboutColors: ReadonlySet<string>;
  /** One object, or a whole group. */
  selected: readonly number[];
  pointed: number | null;
  onPoint: (number: number | null) => void;
  /** null when there is no photo to show an object on. The cards are then only for reading. */
  onSelect: ((numbers: readonly number[]) => void) | null;
  /** The page moves to the card of what a person chose somewhere else. */
  follows?: boolean;
}

/** The width of a picture divided by its height. */
const WIDE = 1.75;
const NORMAL = 1.2;

/** As many next to each other as there is space for. */
const MANY = "grid-cols-[repeat(auto-fill,minmax(min(100%,6.75rem),1fr))] md:max-lg:grid-cols-5";
/** Only one, two or four objects get larger pictures, so no line has an empty place at its end. */
const FEW: Record<number, string> = {
  1: "max-lg:grid-cols-2",
  2: "grid-cols-2",
  4: "grid-cols-2 md:max-lg:grid-cols-4",
};

/**
 * A picture of every object. Two or more with the same name are a group, and its title chooses all of
 * them. Everything that is there only once comes after the groups.
 */
export function ObjectCards({ objects, follows = true, ...props }: ObjectCardsProps) {
  const list = useChosenCard(props.selected, follows);
  const { groups, singles } = arrangeGroups(objects, props.checks);
  return (
    // A tablet has space for two groups next to each other.
    <div ref={list} className="grid gap-x-4 gap-y-5 md:max-lg:grid-cols-2">
      {groups.map((group) => (
        <Group key={group[0]?.number} group={group} {...props} />
      ))}
      {singles.length > 0 && (
        <section className="md:max-lg:col-span-2">
          <h3 className={groups.length > 0 ? TITLE : "sr-only"}>
            <span>
              {groups.length > 0 ? "One of each" : "Objects"}{" "}
              <span className="font-normal text-ink-soft tabular-nums">{singles.length}</span>
            </span>
          </h3>
          <ul
            role="list"
            className={`grid gap-2.5 ${groups.length > 0 ? MANY : (FEW[singles.length] ?? MANY)}`}
          >
            {singles.map((item) => (
              <ObjectCard
                key={item.number}
                item={item}
                shape={groups.length === 0 && singles.length in FEW ? WIDE : NORMAL}
                {...props}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const TITLE = "flex min-h-11 items-center justify-between gap-3 font-semibold wrap-anywhere";

function Group({
  group,
  ...props
}: Omit<ObjectCardsProps, "objects" | "follows"> & {
  group: NumberedObject[];
}) {
  const [first] = group;
  if (!first) return null;
  const { selected, onSelect, checks } = props;
  const isChosen = group.every(({ number }) => selected.includes(number));
  const title = (
    <span>
      {nameInWords(nameOf(first.object, checks))}{" "}
      <span className="font-normal text-ink-soft tabular-nums">{group.length}</span>
    </span>
  );
  // Two or four fill a line when they are wide. So no line has an empty place at its end.
  const isWide = group.length === 2 || group.length === 4;
  return (
    <section>
      <h3>
        {onSelect ? (
          <button
            type="button"
            aria-pressed={isChosen}
            onClick={() => {
              onSelect(isChosen ? [] : group.map(({ number }) => number));
            }}
            className={`${TITLE} w-full cursor-pointer rounded-control text-left aria-pressed:text-signal`}
          >
            {title}{" "}
            <span className="shrink-0 text-small underline decoration-1 underline-offset-4">
              Select all
            </span>
          </button>
        ) : (
          <span className={TITLE}>{title}</span>
        )}
      </h3>
      <ul role="list" className={`grid gap-2.5 ${isWide ? "grid-cols-2" : "grid-cols-3"}`}>
        {group.map((item) => (
          <ObjectCard key={item.number} item={item} shape={isWide ? WIDE : NORMAL} {...props} />
        ))}
      </ul>
    </section>
  );
}

const CARD =
  "flex h-full w-full flex-col overflow-hidden rounded-[0.625rem] border-2 border-transparent bg-card text-left";

function ObjectCard({
  item,
  shape,
  photo,
  checks,
  mainAttribute,
  aboutColors,
  selected,
  pointed,
  onPoint,
  onSelect,
}: Omit<ObjectCardsProps, "objects" | "follows"> & { item: NumberedObject; shape: number }) {
  const { number, color, object } = item;
  const check = checks.get(object.id);
  const name = nameOf(object, checks);
  const isOn = selected.includes(number);
  const mark = (
    <span
      data-mark
      className="min-w-6 rounded-br-code px-1.5 text-center text-[0.8125rem] leading-5.5 font-bold text-[#000] tabular-nums"
      style={{ backgroundColor: color }}
    >
      {number}
    </span>
  );
  const content = (
    <>
      <span className="relative flex w-full items-start justify-between">
        {photo ? (
          <span
            aria-hidden="true"
            className="block w-full bg-idle-band"
            style={cutPicture(photo, object.box, shape)}
          />
        ) : (
          mark
        )}
        {photo && <span className="absolute top-0 left-0 flex">{mark}</span>}
      </span>
      <span className="block px-2 pt-1.5 pb-2.5 leading-snug xl:px-2.5 wrap-anywhere">
        <span
          className={`block font-semibold ${check?.verdict === "wrong" && check.label === undefined ? "line-through" : ""}`}
        >
          {nameInWords(name)}
        </span>
        {name !== object.label && (
          <span className="block text-small">The AI said {readable(object.label)}</span>
        )}
        <Values
          attributes={object.attributes}
          main={mainAttribute}
          aboutColors={aboutColors}
          isComplete={!onSelect}
        />
        {check && <Verdict check={check} />}
      </span>
    </>
  );
  return (
    <li>
      {onSelect ? (
        <button
          type="button"
          data-row={number}
          aria-pressed={isOn}
          onClick={() => {
            onSelect(isOn && selected.length === 1 ? [] : [number]);
          }}
          {...pointing(number, onPoint)}
          className={`${CARD} cursor-pointer transition-colors duration-150 hover:border-edge aria-pressed:border-signal aria-pressed:bg-signal-band aria-pressed:text-signal-ink ${pointed === number && !isOn ? "border-edge" : ""}`}
        >
          {content}
        </button>
      ) : (
        <div className={CARD}>{content}</div>
      )}
    </li>
  );
}

/**
 * On a card only the most important values in words, because the rest comes when a person chooses it.
 * Without that, the card has everything.
 */
function Values({
  attributes,
  main,
  aboutColors,
  isComplete,
}: {
  attributes: Record<string, string>;
  main: string | undefined;
  aboutColors: ReadonlySet<string>;
  isComplete: boolean;
}) {
  const all = Object.entries(attributes);
  if (isComplete) {
    return all.map(([name, value]) => (
      <span key={name} className="block text-small">
        {fieldInWords(name)}: <ValueInWords value={value} isColor={aboutColors.has(name)} />
      </span>
    ));
  }
  const shown = valueOnCard(attributes, main);
  if (!shown) return null;
  return (
    <span className="line-clamp-2 text-small">
      <span className="sr-only">{fieldInWords(shown[0])}: </span>
      <ValueInWords value={shown[1]} isColor={aboutColors.has(shown[0])} />
    </span>
  );
}

function Verdict({ check: { verdict } }: { check: Check }) {
  const isWrong = verdict === "wrong";
  return (
    <span
      className={`mt-1 flex items-center gap-1 text-small font-semibold ${isWrong ? "text-bad" : "text-ok"}`}
    >
      <Icon name={isWrong ? "cross" : "check"} className="size-4" />
      {isWrong ? "Wrong" : "Right"}
    </span>
  );
}

/** What a person chooses on the photo, or with the arrows, also comes into view here. */
function useChosenCard(selected: readonly number[], follows: boolean) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!follows || selected.length === 0) return;
    const card = list.current?.querySelector(`[data-row="${selected[0]}"]`);
    const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card?.scrollIntoView({ block: "nearest", behavior: isStill ? "auto" : "smooth" });
  }, [selected, follows]);
  return list;
}
