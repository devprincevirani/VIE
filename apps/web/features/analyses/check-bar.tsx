import { useId, useRef, useState } from "react";
import { Button } from "../../ui/button";
import { INPUT } from "../../ui/form-field";
import { type NumberedObject, readable, sameNameKey } from "./describe-analysis";
import { groupByName } from "./filter-objects";
import { type Check, type Checks, nameOf, toLabel } from "./use-checks";

/**
 * A person says whether the AI is right about one object or a whole group, and the next one comes.
 * The buttons stay in their place, so many objects need only one finger.
 */
export function CheckBar({
  objects,
  checks,
  selected,
  onSelect,
  onCheck,
}: {
  /** The ones in the list now. */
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
    const last = chosen.at(-1)?.number ?? 0;
    const following = rest.find(({ number }) => number > last) ?? rest[0];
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

  const allAre = (test: (check: Check | undefined) => boolean) =>
    chosen.every(({ object }) => test(checks.get(object.id)));
  const isRenaming = current !== undefined && renaming === choice;
  return (
    <div
      role="group"
      aria-label="Check the result"
      // While it stays in view, its buttons need no margins: the page would move with every focus.
      className="z-1 grid gap-2.5 border-t border-line bg-card p-3.5 max-lg:[@media(min-height:44rem)]:sticky max-lg:[@media(min-height:44rem)]:bottom-[calc(3.8rem+env(safe-area-inset-bottom))] max-lg:[@media(min-height:44rem)]:**:scroll-my-0!"
    >
      <p role="status" className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="min-w-0 font-semibold wrap-anywhere">
          {current
            ? describeChoice(chosen, open.length, checks)
            : done === objects.length
              ? "Everything is checked"
              : "Is the AI right?"}
        </span>
        <span className="text-small text-ink-soft tabular-nums">
          {done} of {objects.length} checked
        </span>
      </p>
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
        <div className="flex flex-wrap gap-2">
          <Button
            ref={right}
            icon="check"
            aria-pressed={allAre((check) => check?.verdict === "right")}
            className="flex-1 gap-1.5! px-1.5! lg:max-xl:*:[svg]:hidden aria-pressed:border-transparent! aria-pressed:bg-ok-band! aria-pressed:text-ok-ink!"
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
            className="flex-1 gap-1.5! px-1.5! lg:max-xl:*:[svg]:hidden aria-pressed:border-transparent! aria-pressed:bg-bad-band! aria-pressed:text-bad-ink!"
            onClick={() => {
              answer({ verdict: "wrong" });
            }}
          >
            Wrong
          </Button>
          <Button
            icon="pencil"
            className="flex-1 gap-1.5! px-1.5! lg:max-xl:*:[svg]:hidden"
            onClick={() => {
              setRenaming(choice);
            }}
          >
            Rename
          </Button>
        </div>
      )}
      {!current && next && (
        <Button
          onClick={() => {
            onSelect([next.number]);
            requestAnimationFrame(() => right.current?.focus());
          }}
        >
          {done === 0 ? "Check the objects" : "Continue"}
        </Button>
      )}
      {(!current || done === objects.length) && (
        <p className="text-small text-ink-soft">
          Your answers are saved only in this browser. The AI’s own answer does not change.
        </p>
      )}
    </div>
  );
}

const keyOf = (items: NumberedObject[]): string => items.map(({ number }) => number).join();

function describeChoice(chosen: NumberedObject[], open: number, checks: Checks): string {
  const [first] = chosen;
  if (!first) return "";
  const name = readable(nameOf(first.object, checks));
  if (chosen.length === 1) return `${first.number} ${name}`;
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
