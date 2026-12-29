import type { AnswerData } from "@vie/contracts";
import { readable } from "./describe-analysis";
import { type Group, isGroup } from "./read-answer";
import { ValueInWords } from "./value-in-words";

interface ValueProps {
  value: unknown;
  /** Of the titles inside. */
  level: number;
  /** The name of its field says that it is a color. */
  isColor?: boolean;
}

/** An answer of any shape in readable words, in the order that the person designed. */
export function AnswerView({ data, level = 3 }: { data: AnswerData; level?: number }) {
  return <Value value={data} level={level} />;
}

function Value({ value, level, isColor = false }: ValueProps) {
  if (Array.isArray(value)) {
    return value.length > 0 ? (
      <Items items={value} level={level} isColor={isColor} />
    ) : (
      <Quiet>None</Quiet>
    );
  }
  if (isGroup(value)) return <Fields group={value} level={level} />;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return <Quiet>Not visible</Quiet>;
  if (value.trim() === "") return <Quiet>Empty</Quiet>;
  return (
    <span className="whitespace-pre-line">
      <ValueInWords value={value} isColor={isColor}>
        {value}
      </ValueInWords>
    </span>
  );
}

function Fields({ group, level }: { group: Group; level: number }) {
  // A name that is a title cannot be in a list of names and values, so it comes between two of them.
  const Title = `h${Math.min(level, 6)}` as "h3";
  return (
    <div className="space-y-3">
      {splitFields(group).map(({ isLong, fields }) =>
        isLong ? (
          fields.map(([name, value]) => (
            <div key={name} className="space-y-1.5">
              <Title className="font-semibold wrap-anywhere">{readable(name)}</Title>
              <div className={Array.isArray(value) ? "" : "border-l border-line pl-3"}>
                <Value value={value} level={level + 1} isColor={isAboutColor(name)} />
              </div>
            </div>
          ))
        ) : (
          <dl key={fields[0]?.[0]} className="space-y-1.5">
            {fields.map(([name, value]) => (
              <div key={name} className="flex flex-wrap gap-x-2">
                <dt className="wrap-anywhere text-ink-soft">{readable(name)}</dt>
                <dd className="font-semibold wrap-anywhere">
                  <Value value={value} level={level} isColor={isAboutColor(name)} />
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
function Items({ items, level, isColor }: { items: unknown[]; level: number; isColor: boolean }) {
  return (
    <ul role="list" className="space-y-1">
      {items.map((item, index) => (
        <li
          key={index}
          className="relative py-1 pl-4 wrap-anywhere before:absolute before:top-[calc(0.0625rem+0.5lh)] before:left-0.5 before:size-1.5 before:rounded-full before:bg-ink-soft"
        >
          <Value value={item} level={level} isColor={isColor} />
        </li>
      ))}
    </ul>
  );
}

function Quiet({ children }: { children: string }) {
  return <span className="font-normal text-ink-soft">{children}</span>;
}

const isAboutColor = (name: string): boolean => /colou?r/i.test(name);

type Field = [name: string, value: unknown];

/** Short fields next to each other share one list. A group or a list gets its own title. */
function splitFields(group: Group) {
  const parts: { isLong: boolean; fields: Field[] }[] = [];
  for (const field of Object.entries(group)) {
    const [, value] = field;
    const isLong = Array.isArray(value) ? value.length > 0 : isGroup(value);
    const last = parts.at(-1);
    if (last?.isLong === isLong) last.fields.push(field);
    else parts.push({ isLong, fields: [field] });
  }
  return parts;
}
