import { ColorSquare, lookOfColors } from "./color-square";

interface SharePart {
  key: string;
  name: string;
  count: number;
  isOn: boolean;
  onPress: () => void;
  /** When the kinds are colors, such as "Grey". Two for "beige/white", and none for "other". */
  colors?: string[] | undefined;
}

/** From the rarest part to the most common one. */
const STRENGTHS = [1, 0.5, 0.3, 0.2, 0.13];

/**
 * One bar for all things together, with a part for each kind, such as "Good 19" and "Worn 3". The
 * buttons below it choose a kind. The rarest one has the strongest color, because it is easy to miss.
 * It is blue, because nobody knows whether a kind is good or bad. Only kinds that are colors look like
 * what they are.
 */
export function ShareBar({ label, parts }: { label: string; parts: SharePart[] }) {
  const sorted = parts.toSorted((a, b) => b.count - a.count);
  const strength = (index: number) => ({
    opacity: STRENGTHS[sorted.length - 1 - index] ?? STRENGTHS.at(-1),
  });
  return (
    <div className="grid gap-2.5">
      <div aria-hidden="true" className="flex h-3 gap-0.75">
        {sorted.map((part, index) => {
          const { className, style } = part.colors
            ? lookOfColors(part.colors)
            : { className: "bg-signal", style: strength(index) };
          return (
            <span
              key={part.key}
              className={`min-w-1.5 rounded-xs first:rounded-l-full last:rounded-r-full ${className}`}
              style={{ ...style, flexGrow: part.count }}
            />
          );
        })}
      </div>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {sorted.map((part, index) => (
          <button
            key={part.key}
            type="button"
            aria-pressed={part.isOn}
            onClick={part.onPress}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line px-3 text-left font-semibold wrap-anywhere transition-colors duration-150 hover:border-ink aria-pressed:border-signal aria-pressed:bg-signal-band aria-pressed:text-signal-ink"
          >
            {part.colors ? (
              <ColorSquare colors={part.colors} />
            ) : (
              <span
                aria-hidden="true"
                className="size-3 shrink-0 rounded-[0.1875rem] bg-signal"
                style={strength(index)}
              />
            )}
            {part.name} <span className="font-normal tabular-nums">{part.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
