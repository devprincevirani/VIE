import { useId, useRef, useState } from "react";
import { Button } from "../../ui/button";
import { INPUT } from "../../ui/form-field";
import { Meter } from "../../ui/meter";
import { findColorAttributes } from "./colors-in-words";
import {
  certaintyIn,
  fieldInWords,
  nameInWords,
  type NumberedObject,
  readable,
  sameNameKey,
} from "./describe-analysis";
import { ValueInWords } from "./value-in-words";
import { groupByName } from "./filter-objects";
import { type Check, type Checks, nameOf, toLabel } from "./use-checks";

/**
 * Everything about the object that a person chose. They say whether the AI is right about it, or about
 * a whole group, and the next one comes. The buttons stay in their place, so many objects need only
 * one finger.
 */
export function ObjectDetails({
  objects,
  checks,
  selected,
  onSelect,
  onCheck,
}: {
  /** The ones on the page now, in the order of the page. */
  objects: NumberedObject[];
  checks: Checks;
  /** One object, or a whole group. */
  selected: readonly number[];
  onSelect: (numbers: readonly number[]) => void;
  onCheck: (objectId: string, check: Check | null) => void;
}) {
  /** The choice for which a person types a name. */
  const [renaming, setRenaming] = useState<string | null>(null);
  /** The choice that came by itself after a group. The next one is then a group again. */
  const [cameAfterGroup, setCameAfterGroup] = useState<string | null>(null);
  const right = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const isOpen = ({ object }: NumberedObject) => !checks.has(object.id);
  const done = objects.filter((item) => !isOpen(item)).length;
  const next = objects.find(isOpen);

  const chosen = objects.filter(({ number }) => selected.includes(number));
  const [current] = chosen;
  const choice = keyOf(chosen);
  // An answer for a group does not change what a person said about one object in it before.
  const open = chosen.filter(isOpen);
  const asked = open.length > 0 ? open : chosen;

  const goOn = () => {
    const isAsked = (item: NumberedObject) => asked.includes(item);
    const rest = objects.filter((item) => !isAsked(item) && isOpen(item));
    const last = chosen.at(-1);
    const after = last ? objects.slice(objects.indexOf(last) + 1) : objects;
    const following = after.find((item) => rest.includes(item)) ?? rest[0];
    if (!following) return;
    if (chosen.length === 1 && cameAfterGroup !== choice) {
      onSelect([following.number]);
      return;
    }
    const group = groupByName(rest, checks).find((same) => same.includes(following)) ?? [];
    setCameAfterGroup(keyOf(group));
    onSelect(group.map(({ number }) => number));
  };
  const answer = (check: Check) => {
    const isName = ({ object }: NumberedObject) =>
      check.label !== undefined && sameNameKey(check.label) === sameNameKey(object.label);
    const isSame = asked.every(({ object }) => {
      const before = checks.get(object.id);
      return before?.verdict === check.verdict && before.label === check.label;
    });
    setRenaming(null);
    for (const item of asked) {
      // A second press takes the answer back, and so does the name that the AI used.
      onCheck(item.object.id, isSame || isName(item) ? null : check);
    }
    if (!isSame && asked.some((item) => !isName(item))) goOn();
  };

  /** Without an answer, to look at the next one or the one before. */
  const move = (steps: number) => {
    const from = steps > 0 ? chosen.at(-1) : current;
    const place = from ? objects.indexOf(from) + steps : 0;
    const next = objects.at(place % objects.length);
    if (next) onSelect([next.number]);
  };

  const allAre = (test: (check: Check | undefined) => boolean) =>
    chosen.every(({ object }) => test(checks.get(object.id)));
  const isRenaming = current !== undefined && renaming === choice;
  const count = `${done} of ${objects.length} checked`;
  return (
    <div
      role="group"
      aria-label="Check the result"
      className={`z-2 grid content-start gap-3 rounded-panel bg-card p-4 lg:min-h-38 ${SHEET}`}
    >
      <div className="flex items-center gap-1">
        <div role="status" className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2.5 text-lead leading-tight font-bold wrap-anywhere lg:text-title">
            {current && chosen.length === 1 && (
              <>
                <ObjectNumber item={current} />{" "}
              </>
            )}
            <span className="min-w-0">
              {current
                ? describeChoice(chosen, open.length, checks)
                : done === objects.length
                  ? "Everything is checked"
                  : "Is the AI right?"}
            </span>
          </h2>{" "}
          {/* It has its own line below when nothing is chosen. */}
          <span className="sr-only">{count}</span>
        </div>
        {current && (
          <>
            <span aria-hidden="true" className="px-2 text-small text-ink-soft max-sm:hidden">
              {count}
            </span>
            <Button
              tone="quiet"
              size="icon"
              icon="back"
              aria-label="Previous object"
              onClick={() => {
                move(-1);
              }}
            />
            <Button
              tone="quiet"
              size="icon"
              icon="next"
              aria-label="Next object"
              onClick={() => {
                move(1);
              }}
            />
            <Button
              tone="quiet"
              size="icon"
              icon="cross"
              aria-label="Close the details"
              onClick={() => {
                onSelect([]);
                requestAnimationFrame(() => start.current?.focus());
              }}
            />
          </>
        )}
      </div>
      {current && isRenaming && (
        <Rename
          key={choice}
          name={readable(nameOf(current.object, checks))}
          isGroup={asked.length > 1}
          known={[...new Set(objects.map(({ object }) => readable(object.label)))]}
          onSave={(label) => {
            // The buttons come back, and the keyboard goes on there.
            requestAnimationFrame(() => right.current?.focus());
            answer({ verdict: "wrong", label });
          }}
          onCancel={() => {
            requestAnimationFrame(() => right.current?.focus());
            setRenaming(null);
          }}
        />
      )}
      {current && !isRenaming && (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          {chosen.length === 1 ? (
            <Attributes item={current} objects={objects} />
          ) : (
            <p className="text-ink-soft">
              One answer counts for {asked.length === 1 ? "this one" : `all ${asked.length}`}.
            </p>
          )}
          <div className="ml-auto flex flex-wrap gap-2 max-sm:w-full">
            <Button
              ref={right}
              icon="check"
              aria-pressed={allAre((check) => check?.verdict === "right")}
              className="px-3.5! max-sm:flex-1 max-sm:gap-1.5! max-sm:px-1.5! aria-pressed:border-transparent! aria-pressed:bg-ok-band! aria-pressed:text-ok-ink!"
              onClick={() => {
                answer({ verdict: "right" });
              }}
            >
              Right
            </Button>
            <Button
              icon="cross"
              aria-pressed={allAre(
                (check) => check?.verdict === "wrong" && check.label === undefined,
              )}
              className="px-3.5! max-sm:flex-1 max-sm:gap-1.5! max-sm:px-1.5! aria-pressed:border-transparent! aria-pressed:bg-bad-band! aria-pressed:text-bad-ink!"
              onClick={() => {
                answer({ verdict: "wrong" });
              }}
            >
              Wrong
            </Button>
            <Button
              icon="pencil"
              className="px-3.5! max-sm:flex-1 max-sm:gap-1.5! max-sm:px-1.5!"
              onClick={() => {
                setRenaming(choice);
              }}
            >
              Rename
            </Button>
          </div>
        </div>
      )}
      {!current && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-28 flex-1">
            <CheckHint className="pb-2.5 max-lg:hidden" />
            <Meter share={done / objects.length} className="max-w-96" />
            <p aria-hidden="true" className="pt-1.5 text-small text-ink-soft tabular-nums">
              {count}
            </p>
          </div>
          {next && (
            <Button
              ref={start}
              tone="solid"
              onClick={() => {
                onSelect([next.number]);
                requestAnimationFrame(() => right.current?.focus());
              }}
            >
              {done === 0 ? "Check the objects" : "Continue"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** On a phone it comes from the bottom, above the menu, where the thumb is. */
const SHEET =
  "max-lg:order-last max-lg:max-h-[48svh] max-lg:overflow-y-auto max-lg:border max-lg:border-line max-lg:shadow-lift max-lg:**:scroll-my-0! max-lg:[@media(min-height:36rem)]:sticky max-lg:[@media(min-height:36rem)]:bottom-[calc(4.25rem+env(safe-area-inset-bottom))]";

export function CheckHint({ className = "" }: { className?: string }) {
  return (
    <p className={`text-small text-pretty text-ink-soft ${className}`}>
      AI can miss objects or name them wrongly. Your answers are saved only in this browser, and the
      AI’s own answer does not change.
    </p>
  );
}

/** In the color of its marks on the photo. */
export function ObjectNumber({ item: { number, color } }: { item: NumberedObject }) {
  return (
    <span
      className="min-w-7 shrink-0 rounded-code px-1.5 text-center text-base text-[#000] tabular-nums"
      style={{ backgroundColor: color }}
    >
      {number}
    </span>
  );
}

/** Every value of one object with its name. */
export function Attributes({
  item: { object },
  objects,
}: {
  item: NumberedObject;
  /** All of them together show which attribute is about colors. */
  objects: NumberedObject[];
}) {
  const all = Object.entries(object.attributes);
  const aboutColors = findColorAttributes(objects.map((item) => item.object));
  if (all.length === 0) return <p className="text-ink-soft">The AI says nothing more about it.</p>;
  return (
    <dl className="flex min-w-0 flex-wrap gap-x-7 gap-y-2 lg:gap-x-5">
      {all.map(([name, value]) => {
        const share = certaintyIn(name, value);
        return (
          <div key={name}>
            <dt className="text-small text-ink-soft wrap-anywhere">{fieldInWords(name)}</dt>
            <dd className="font-semibold wrap-anywhere">
              {share === null ? (
                <ValueInWords value={value} isColor={aboutColors.has(name)} />
              ) : (
                <span className="flex items-center gap-2 tabular-nums">
                  <Meter share={share} className="w-14" /> {Math.round(share * 100)}%
                </span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

const keyOf = (items: NumberedObject[]): string => items.map(({ number }) => number).join();

function describeChoice(chosen: NumberedObject[], open: number, checks: Checks): string {
  const [first] = chosen;
  if (!first) return "";
  const name = nameInWords(nameOf(first.object, checks));
  if (chosen.length === 1) return name;
  return open === 0 || open === chosen.length
    ? `${name}, all ${chosen.length}`
    : `${name}, the ${open} not checked yet`;
}

function Rename({
  name,
  isGroup,
  known,
  onSave,
  onCancel,
}: {
  name: string;
  isGroup: boolean;
  /** Names to choose from. Any other name is also fine. */
  known: string[];
  onSave: (label: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [text, setText] = useState(name);
  const label = toLabel(text);
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (label !== "") onSave(label);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
    >
      <label htmlFor={id} className="text-small font-semibold">
        {isGroup ? "What are they really?" : "What is it really?"}
      </label>
      <input
        id={id}
        ref={selectAll}
        value={text}
        maxLength={64}
        list={`${id}-known`}
        autoComplete="off"
        className={INPUT}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <datalist id={`${id}-known`}>
        {known.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      <div className="flex gap-2">
        <Button type="submit" tone="solid" blocked={label === ""} className="flex-1">
          Save name
        </Button>
        <Button className="flex-1" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Ready to type a new name over the old one. */
function selectAll(input: HTMLInputElement | null) {
  input?.focus();
  input?.select();
}
