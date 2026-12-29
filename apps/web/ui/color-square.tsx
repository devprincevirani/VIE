/** A real color next to its name, such as "Brown". Two colors share it, and without one it is empty. */
export function ColorSquare({ colors, className = "" }: { colors: string[]; className?: string }) {
  const look = lookOfColors(colors);
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-4 shrink-0 rounded-[0.1875rem] align-[-0.15em] ${look.className} ${className}`}
      style={look.style}
    />
  );
}

/** For anything that has the color of a thing. The edge keeps white visible on white. */
export const lookOfColors = (colors: string[]) => ({
  className: `border border-edge ${colors.length === 0 ? "border-dashed" : ""}`,
  style: { background: paint(colors) },
});

/** Next to each other, each with the same space. */
const paint = (colors: string[]): string =>
  colors.length < 2
    ? (colors[0] ?? "none")
    : `linear-gradient(90deg, ${colors
        .map((color, index) => {
          const edge = (place: number) => `${(place / colors.length) * 100}%`;
          return `${color} ${edge(index)} ${edge(index + 1)}`;
        })
        .join(", ")})`;
