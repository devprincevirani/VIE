import { type NumberedObject, readable } from "./describe-analysis";

export function ObjectList({
  objects,
  selected,
  onSelect,
}: {
  objects: NumberedObject[];
  selected: number | null;
  onSelect: (number: number | null) => void;
}) {
  return (
    <ul role="list" className="border-t border-line">
      {objects.map(({ number, object }) => (
        <li key={number} className="border-b border-line">
          <button
            type="button"
            aria-pressed={selected === number}
            onClick={() => {
              onSelect(selected === number ? null : number);
            }}
            className="flex min-h-12 w-full cursor-pointer items-baseline gap-3 px-2 py-2.5 text-left hover:bg-idle-band aria-pressed:bg-idle-band"
          >
            <span className="min-w-7 text-small text-ink-soft tabular-nums">{number}</span>
            <span className="flex-1 font-semibold">{readable(object.label)}</span>
            {Object.entries(object.attributes).map(([name, value]) => (
              <span key={name} className="text-small text-ink-soft">
                <span className="sr-only">{readable(name)}: </span>
                {readable(value)}
              </span>
            ))}
          </button>
        </li>
      ))}
    </ul>
  );
}
