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
  return [...Map.groupBy(objects, ({ object }) => object.label)].map(([label, same]) => (
    <section key={label} className="border-t border-line first:border-t-0">
      <h3 className="z-1 flex justify-between gap-3 bg-card px-4 pt-2.5 pb-1 font-semibold lg:sticky lg:top-0">
        <span className="wrap-anywhere">{readable(label)}</span>
        <span className="tabular-nums">{same.length}</span>
      </h3>
      <ul role="list" className="pb-1">
        {same.map((item) => (
          <li key={item.number}>
            {onSelect ? (
              <button
                type="button"
                data-row={item.number}
                aria-pressed={selected === item.number}
                onClick={() => {
                  onSelect(selected === item.number ? null : item.number);
                }}
                className={`${ROW} group cursor-pointer text-left -outline-offset-3 hover:bg-idle-band aria-pressed:bg-signal-band aria-pressed:text-signal-ink ${STAYS_IN_VIEW}`}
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
    </section>
  ));
}

const ROW = "flex min-h-11 w-full items-center gap-3 px-4 py-1.5";
/** Margins that keep something that gets the focus out from under the photo and the menu. */
export const STAYS_IN_VIEW =
  "max-lg:scroll-mb-20 max-lg:[@media(min-height:36rem)]:scroll-mt-[calc(min(50svh,20rem)+4rem)] lg:scroll-mt-12";

/** Looks like the number on the photo. */
export function NumberMark({ number, color }: Pick<NumberedObject, "number" | "color">) {
  return (
    <span
      className="inline-block min-w-7 px-1 text-center text-small font-bold text-[#000] tabular-nums outline outline-[#000]"
      style={{ backgroundColor: color }}
    >
      {number}
    </span>
  );
}

function Row({ number, color, object }: NumberedObject) {
  return (
    <>
      <NumberMark number={number} color={color} />
      <span className="sr-only">{readable(object.label)}</span>
      <span className="ml-auto flex flex-wrap justify-end gap-x-3">
        {Object.entries(object.attributes).map(([name, value]) => (
          <span key={name} className="wrap-anywhere">
            <span className="sr-only">{readable(name)}: </span>
            {readable(value)}
          </span>
        ))}
      </span>
    </>
  );
}
