import type { Image } from "@vie/contracts";
import { useLayoutEffect, useRef, useState } from "react";
import type { NumberedObject } from "./describe-analysis";
import { placeTags, type Size } from "./place-tags";

const percent = (share: number): string => `${share * 100}%`;

/** In rem, so a tag grows with the text. */
const TAG_HEIGHT = 1.25;
const tagWidth = (number: number): number => 0.6875 + 0.5625 * String(number).length;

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
  const frame = useRef<HTMLDivElement>(null);
  const { photo, rem } = useSizes(frame);
  const [isBroken, setIsBroken] = useState(false);

  if (image.display_url === null || image.width === null || image.height === null) return null;
  if (isBroken) {
    return (
      <p className="rounded-control bg-idle-band p-5 text-idle-ink">
        The photo cannot be shown now. Reload the page to try again.
      </p>
    );
  }

  const toggle = (number: number) => {
    onSelect(selected === number ? null : number);
  };
  const strength = (number: number) =>
    selected === null || selected === number ? "opacity-100" : "opacity-25";
  // Small boxes come last, so a big box never covers them.
  const bySize = objects.toSorted(
    (a, b) => b.object.box.width * b.object.box.height - a.object.box.width * a.object.box.height,
  );
  const tags = placeTags(
    objects.map(({ object }) => object.box),
    photo,
    objects.map(({ number }) => ({ width: tagWidth(number) * rem, height: TAG_HEIGHT * rem })),
  );

  return (
    <div
      ref={frame}
      className={`relative mx-auto w-full overflow-hidden rounded-control ${
        // On a small screen the list is below the photo, and needs its part of the screen.
        objects.length > 0 ? "[--photo-height:50svh] lg:[--photo-height:80svh]" : ""
      }`}
      // A tall photo stays small enough to see it as a whole.
      style={{ maxWidth: `calc(var(--photo-height, 80svh) * ${image.width / image.height})` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- The Image service already made this copy, and its link expires. */}
      <img
        src={image.display_url}
        width={image.width}
        height={image.height}
        alt="The analyzed photo"
        className="block h-auto w-full bg-idle-band"
        onError={() => {
          setIsBroken(true);
        }}
      />
      <div aria-hidden="true">
        {bySize.map(({ number, object: { box } }) => (
          <div
            key={number}
            data-box={number}
            onClick={() => {
              toggle(number);
            }}
            className={`absolute cursor-pointer border-2 border-[#fff] shadow-[0_0_0_1.5px_#000,inset_0_0_0_1.5px_#000] transition-opacity duration-150 ${strength(number)}`}
            style={{
              left: percent(box.x),
              top: percent(box.y),
              width: percent(box.width),
              height: percent(box.height),
            }}
          />
        ))}
        {/* The numbers come after all boxes, so no line goes through them. */}
        {objects.map(({ number }, index) => (
          <span
            key={number}
            data-tag={number}
            onClick={() => {
              toggle(number);
            }}
            className={`absolute flex cursor-pointer items-center justify-center bg-[#000] text-small leading-none font-bold text-[#fff] tabular-nums outline outline-[#fff] transition-opacity duration-150 ${selected === number ? "z-1" : ""} ${strength(number)}`}
            style={{
              left: tags[index]?.x,
              top: tags[index]?.y,
              width: `${tagWidth(number)}rem`,
              height: `${TAG_HEIGHT}rem`,
            }}
          >
            {number}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The size of the photo on this screen, and of 1rem, in pixels. */
function useSizes(frame: React.RefObject<HTMLDivElement | null>): { photo: Size; rem: number } {
  const [sizes, setSizes] = useState({ photo: { width: 0, height: 0 }, rem: 16 });
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => {
      setSizes({
        photo: { width: element.clientWidth, height: element.clientHeight },
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [frame]);
  return sizes;
}
