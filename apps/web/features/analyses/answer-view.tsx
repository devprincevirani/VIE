import type { AnswerData } from "@vie/contracts";
import { Button } from "../../ui/button";
import { type NumberedObject, readable } from "./describe-analysis";
import { isGroup, type Places } from "./find-places";
import { NumberMark, STAYS_IN_VIEW } from "./object-list";

interface View {
  places: Places;
  selected: number | null;
  /** null when there is no photo to show a box on. The answer is then only for reading. */
  onSelect: ((number: number | null) => void) | null;
}

interface ValueProps {
  value: unknown;
  /** Of the titles inside. */
  level: number;
  /** An item of a list shows by itself that it is chosen, so its fields do not. */
  isInItem?: boolean;
  view: View;
}

/** An answer of any shape in readable words, in the order that the person designed. */
export function AnswerView({ data, ...view }: View & { data: AnswerData }) {
  return <Value value={data} level={3} view={view} />;
}

function Value({ value, view, ...props }: ValueProps) {
  const place = view.places.get(value);
  if (place) return <Place item={place} view={view} />;
  if (Array.isArray(value)) {
    return value.length > 0 ? <Items items={value} view={view} {...props} /> : <Quiet>None</Quiet>;
  }
  if (isGroup(value)) return <Fields group={value} view={view} {...props} />;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return <Quiet>Not visible</Quiet>;
  if (value.trim() === "") return <Quiet>Empty</Quiet>;
  return <span className="whitespace-pre-line">{value}</span>;
}

function Fields({
  group,
  level,
  isInItem = false,
  view,
}: Omit<ValueProps, "value"> & { group: Record<string, unknown> }) {
  // A name that is a title cannot be in a list of names and values, so it comes between two of them.
  const Title = `h${Math.min(level, 6)}` as "h3";
  return (
    <div className="space-y-3">
      {splitFields(group, view.places).map(({ isLong, fields }) =>
        isLong ? (
          fields.map(([name, value]) => (
            <div key={name} className="space-y-1.5">
              <Title className="font-semibold wrap-anywhere">{readable(name)}</Title>
              <div className={Array.isArray(value) ? "" : "border-l border-line pl-3"}>
                <Value value={value} level={level + 1} isInItem={isInItem} view={view} />
              </div>
            </div>
          ))
        ) : (
          <dl key={fields[0]?.[0]} className="space-y-1">
            {fields.map(([name, value]) => (
              <div
                key={name}
                data-chosen={(!isInItem && isChosen(value, view)) || undefined}
                className={`-mx-2 px-2 py-1 ${CHOSEN}`}
              >
                <dt className="text-small wrap-anywhere text-ink-soft in-data-chosen:text-inherit">
                  {readable(name)}
                </dt>
                <dd className="wrap-anywhere">
                  <Value value={value} level={level} view={view} />
                </dd>
              </div>
            ))}
          </dl>
        ),
      )}
    </div>
  );
}

/** Without numbers, because those would look like the numbers on the photo. */
function Items({ items, level, view }: Omit<ValueProps, "value"> & { items: unknown[] }) {
  return (
    <ul role="list" className="space-y-1">
      {items.map((item, index) => (
        <li
          key={index}
          data-chosen={isChosen(item, view) || undefined}
          className={`relative py-1.5 pr-2 pl-5 wrap-anywhere before:absolute before:top-[calc(0.1875rem+0.5lh)] before:left-1.5 before:size-1.5 before:rounded-full before:bg-ink-soft ${CHOSEN}`}
        >
          <Value value={item} level={level} isInItem view={view} />
        </li>
      ))}
    </ul>
  );
}

const CHOSEN =
  "rounded-control transition-colors duration-150 data-chosen:bg-signal-band data-chosen:text-signal-ink";

/** The number of a box on the photo. A button, as long as there is a photo. */
function Place({ item, view: { selected, onSelect } }: { item: NumberedObject; view: View }) {
  const { number } = item;
  if (!onSelect) {
    return (
      <span className="inline-block py-0.5">
        <span className="sr-only">Number </span>
        <NumberMark {...item} />
      </span>
    );
  }
  return (
    <Button
      data-row={number}
      aria-pressed={selected === number}
      onClick={() => {
        onSelect(selected === number ? null : number);
      }}
      className={`my-1 aria-pressed:border-signal aria-pressed:bg-signal aria-pressed:text-on-signal aria-pressed:not-aria-disabled:hover:border-signal ${STAYS_IN_VIEW}`}
    >
      <NumberMark {...item} /> Show on photo
    </Button>
  );
}

function Quiet({ children }: { children: string }) {
  return <span className="text-ink-soft in-data-chosen:text-inherit">{children}</span>;
}

type Field = [name: string, value: unknown];

/** Short fields next to each other share one list. A group or a list gets its own title. */
function splitFields(group: Record<string, unknown>, places: Places) {
  const parts: { isLong: boolean; fields: Field[] }[] = [];
  for (const field of Object.entries(group)) {
    const [, value] = field;
    const isLong = !places.has(value) && (Array.isArray(value) ? value.length > 0 : isGroup(value));
    const last = parts.at(-1);
    if (last?.isLong === isLong) last.fields.push(field);
    else parts.push({ isLong, fields: [field] });
  }
  return parts;
}

/** True for what is closest to the box: a list inside has its own items, and one of those is it. */
function isChosen(value: unknown, view: View): boolean {
  const place = view.places.get(value);
  if (place) return place.number === view.selected;
  return isGroup(value) && Object.values(value).some((inner) => isChosen(inner, view));
}
