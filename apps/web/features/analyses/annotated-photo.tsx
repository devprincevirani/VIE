import type { Image } from "@vie/contracts";
import type { NumberedObject } from "./describe-analysis";

const percent = (share: number): string => `${share * 100}%`;

/**
 * The photo with its boxes. For screen readers it is one picture, because the list next to it says
 * the same in words.
 */
export function AnnotatedPhoto({
  image,
  objects,
  selected,
  onSelect,
}: {
  image: Image;
  objects: NumberedObject[];
  selected: number | null;
  onSelect: (number: number | null) => void;
}) {
  if (image.display_url === null || image.width === null || image.height === null) return null;
  // Small boxes come last, so a big box never covers them.
  const bySize = objects.toSorted(
    (a, b) => b.object.box.width * b.object.box.height - a.object.box.width * a.object.box.height,
  );
  return (
    <div
      className="relative mx-auto w-full overflow-hidden rounded-control"
      // A tall photo stays small enough to see it as a whole.
      style={{ maxWidth: `calc(80svh * ${image.width / image.height})` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- The Image service already made this copy, and its link expires. */}
      <img
        src={image.display_url}
        width={image.width}
        height={image.height}
        alt="The analyzed photo"
        className="block h-auto w-full bg-idle-band"
      />
      <div aria-hidden="true">
        {bySize.map(({ number, object: { box } }) => (
          <div
            key={number}
            data-box={number}
            onClick={() => {
              onSelect(selected === number ? null : number);
            }}
            className={`absolute cursor-pointer border-2 border-[#fff] shadow-[0_0_0_1.5px_#000,inset_0_0_0_1.5px_#000] transition-opacity duration-150 ${
              selected === null || selected === number ? "opacity-100" : "opacity-25"
            }`}
            style={{
              left: percent(box.x),
              top: percent(box.y),
              width: percent(box.width),
              height: percent(box.height),
            }}
          >
            <span className="absolute top-0 left-0 min-w-6 bg-[#000] px-1 text-center text-small font-bold text-[#fff] tabular-nums">
              {number}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
