import { type NumberedObject, readable } from "./describe-analysis";

export function ObjectList({
  objects,
  selected,
  onSelect,
}: {
  objects: NumberedObject[];
  selected: number | null;
  /** null when there is no photo to show a box on. The list is then only for reading. */
  onSelect: ((number: number | null) => void) | null;
}) {
  return (
    <ul role="list" className="border-t border-line">
      {objects.map((item) => (
        <li key={item.number} className="border-b border-line">
          {onSelect ? (
            <button
              type="button"
              aria-pressed={selected === item.number}
              onClick={() => {
                onSelect(selected === item.number ? null : item.number);
              }}
              // The margin keeps a row that gets the focus out from under the photo.
              className={`${ROW} cursor-pointer text-left hover:bg-idle-band aria-pressed:bg-idle-band max-lg:scroll-mt-[52svh]`}
            >
              <Row {...item} />
            </button>
          ) : (
            <div className={ROW}>
              <Row {...item} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

const ROW = "flex min-h-12 w-full flex-wrap items-baseline gap-x-3 px-2 py-2.5";

function Row({ number, object }: NumberedObject) {
  return (
    <>
      <span className="min-w-7 text-small text-ink-soft tabular-nums">{number}</span>
      <span className="flex-1 font-semibold wrap-anywhere">{readable(object.label)}</span>
      {Object.entries(object.attributes).map(([name, value]) => (
        <span key={name} className="text-small text-ink-soft">
          <span className="sr-only">{readable(name)}: </span>
          {readable(value)}
        </span>
      ))}
    </>
  );
}
