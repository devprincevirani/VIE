import { Icon } from "../../ui/icon";
import { fieldInWords, type NumberedObject, readable, valueInWords } from "./describe-analysis";
import { groupByName } from "./filter-objects";
import { ObjectPicture, type Photo } from "./object-picture";
import { type Checks, nameOf } from "./use-checks";

interface ObjectListProps {
  objects: NumberedObject[];
  /** null when it was deleted. */
  photo: Photo | null;
  checks: Checks;
  /** One object, or a whole group. */
  selected: readonly number[];
  /** null when there is no photo to show a box on. The list is then only for reading. */
  onSelect: ((numbers: readonly number[]) => void) | null;
}

/** Two or more objects with the same name are a group. Its title chooses all of them. */
export function ObjectList({ objects, ...props }: ObjectListProps) {
  // One attribute is clear without its name, such as "Good". With more, nobody knows which is which.
  const hasNames =
    new Set(objects.flatMap(({ object }) => Object.keys(object.attributes))).size > 1;
  return (
    <div className="divide-y divide-line">
      {groupByName(objects, props.checks).map((group) => (
        <Group key={group[0]?.number} group={group} hasNames={hasNames} {...props} />
      ))}
    </div>
  );
}

function Group({
  group,
  photo,
  checks,
  selected,
  onSelect,
  hasNames,
}: Omit<ObjectListProps, "objects"> & { group: NumberedObject[]; hasNames: boolean }) {
  const [first] = group;
  if (!first) return null;
  const isGroup = group.length > 1;
  const isChosen = isGroup && group.every(({ number }) => selected.includes(number));
  const rows = (
    <ul
      role="list"
      className={`divide-y divide-line ${isGroup ? `border-l-4 ${isChosen ? "border-signal" : "border-line"}` : ""}`}
    >
      {group.map((item) => {
        const isOn = selected.includes(item.number);
        const isOnly = isOn && selected.length === 1;
        return (
          <li key={item.number}>
            {onSelect ? (
              <button
                type="button"
                data-row={item.number}
                aria-pressed={isOn}
                onClick={() => {
                  onSelect(isOnly ? [] : [item.number]);
                }}
                className={`${ROW} ${PRESSABLE}`}
              >
                <Row item={item} photo={photo} checks={checks} hasNames={hasNames} />
              </button>
            ) : (
              <div className={ROW}>
                <Row item={item} photo={photo} checks={checks} hasNames={hasNames} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
  if (!isGroup) return rows;

  const title = (
    <>
      <span className="inline-block min-w-0 wrap-anywhere first-letter:uppercase">
        {readable(nameOf(first.object, checks))}
      </span>{" "}
      <span className="font-normal tabular-nums">{group.length}</span>
    </>
  );
  return (
    <section>
      <h3 className="z-1 border-b border-line bg-ground font-semibold lg:sticky lg:top-0">
        {onSelect ? (
          <button
            type="button"
            aria-pressed={isChosen}
            onClick={() => {
              onSelect(isChosen ? [] : group.map(({ number }) => number));
            }}
            className={`flex min-h-11 w-full items-center gap-2 px-3.5 py-1.5 ${PRESSABLE}`}
          >
            {title}{" "}
            <span className="ml-auto shrink-0 text-small underline decoration-1 underline-offset-4">
              Select all
            </span>
          </button>
        ) : (
          <span className="flex min-h-11 items-center gap-2 px-3.5 py-1.5">{title}</span>
        )}
      </h3>
      {rows}
    </section>
  );
}

const PRESSABLE =
  "cursor-pointer text-left -outline-offset-3 hover:bg-idle-band aria-pressed:bg-signal-band aria-pressed:text-signal-ink";
const ROW = "flex min-h-11 w-full items-center gap-3 px-3.5 py-2";

/** Looks like the number on the photo. */
export function NumberMark({
  number,
  color,
  className = "",
}: Pick<NumberedObject, "number" | "color"> & { className?: string }) {
  return (
    <span
      data-mark
      className={`inline-block min-w-6 px-1 text-center text-[0.8125rem] leading-5 font-bold text-[#000] tabular-nums outline outline-[#000]/55 ${className}`}
      style={{ backgroundColor: color }}
    >
      {number}
    </span>
  );
}

function Row({
  item: { number, color, object },
  photo,
  checks,
  hasNames,
}: Pick<ObjectListProps, "photo" | "checks"> & {
  item: NumberedObject;
  /** Shows the name of each attribute, also to people who see the page. */
  hasNames: boolean;
}) {
  const check = checks.get(object.id);
  const name = nameOf(object, checks);
  const isWrong = check?.verdict === "wrong";
  return (
    <>
      <span className="relative flex shrink-0">
        <NumberMark
          number={number}
          color={color}
          className={photo ? "absolute top-0 left-0" : ""}
        />
        {photo && <ObjectPicture photo={photo} box={object.box} color={color} />}
      </span>
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span
          className={`block leading-snug font-semibold first-letter:uppercase ${isWrong && check.label === undefined ? "line-through" : ""}`}
        >
          {readable(name)}
        </span>
        {name !== object.label && (
          <span className="block text-small">The AI said {readable(object.label)}</span>
        )}
        <span className="flex flex-wrap gap-x-3 text-small">
          {Object.entries(object.attributes).map(([name, value]) => (
            <span key={name}>
              <span className={hasNames ? "" : "sr-only"}>{fieldInWords(name)}: </span>
              <span className={hasNames ? "font-semibold" : ""}>{valueInWords(value)}</span>
            </span>
          ))}
        </span>
      </span>
      {check && (
        <span
          className={`flex shrink-0 items-center gap-1 text-small font-semibold ${isWrong ? "text-bad" : "text-ok"}`}
        >
          <Icon name={isWrong ? "cross" : "check"} className="size-4.5" />
          {isWrong ? "Wrong" : "Right"}
        </span>
      )}
    </>
  );
}
