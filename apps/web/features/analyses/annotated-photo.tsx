import type { Image } from "@vie/contracts";
import { useCallback, useState } from "react";
import { Choice } from "../../ui/choice";
import { Icon } from "../../ui/icon";
import { Notice } from "../../ui/notice";
import { Stage, type StageMode } from "../../ui/stage";
import { type NumberedObject, readable } from "./describe-analysis";
import { placeTags, type Size } from "./place-tags";
import { type Label, placeTagsIn3d } from "./place-tags-in-3d";
import { type Checks, isNotThere, nameOf } from "./use-checks";
import { usePhotoView } from "./use-photo-view";
import { fitScale } from "./view-in-3d";

const VIEWS = [
  ["flat", "Flat"],
  ["3d", "3D"],
] as const;

/** In rem, so a tag grows with the text. */
const TAG_HEIGHT = 1;
const tagWidth = (number: number): number => 0.3 + 0.45 * String(number).length;
/** A chosen object also shows its name, so its tag is larger. */
const CHOSEN_TAG_HEIGHT = 1.25;

/** How the photo is turned and lifted at the start. The places of the numbers depend on it. */
const TURN = { x: 14, y: -32 };
/** The largest scale. It gets smaller when an object would leave the stage. */
const SCALE = 0.8;
const SHIFT = { cqw: 2 };
const DEPTH = { rem: 16, cqw: 34 };
/** How far a chosen object comes out in front of the others, in rem. */
const RAISE = 4.5;
/** The space that stays free at the edge of the stage, in rem. */
const EDGE = 0.5;

const percent = (share: number): string => `${share * 100}%`;
const css = (values: Record<string, string | number>) => values as React.CSSProperties;

interface AnnotatedPhotoProps {
  /** null until the photo is ready. */
  image: Image | null;
  objects: NumberedObject[];
  /** The AI looks at the photo now. */
  isWaiting: boolean;
  selected: number | null;
  /** The others are only there faintly. */
  isShown: (item: NumberedObject) => boolean;
  /** What a person said about the objects. */
  checks: Checks;
  onSelect: (number: number | null) => void;
}

/**
 * The photo with its boxes, flat or in 3D. For screen readers it is one picture, because the list
 * next to it says the same in words.
 */
export function AnnotatedPhoto({
  image,
  objects,
  isWaiting,
  selected,
  isShown,
  checks,
  onSelect,
}: AnnotatedPhotoProps) {
  const [chosenView, chooseView] = usePhotoView();
  const [lift, setLift] = useState(1);
  const [isBroken, setIsBroken] = useState(false);
  const [measurePhoto, sizes] = useSizes();

  const address = image?.display_url ?? null;
  const ratio = image?.width && image.height ? image.width / image.height : 1.5;
  if (isBroken) {
    return <Notice>The photo cannot be shown now. Reload the page to try again.</Notice>;
  }

  const hasObjects = objects.length > 0;
  // Without objects there is nothing to lift.
  const view = isWaiting ? "3d" : hasObjects ? chosenView : "flat";
  const is3d = view === "3d";
  const heights = findHeights(objects, lift);
  const { scale, labels } = arrange(objects, heights, sizes, view, selected);
  return (
    <>
      <Stage
        ratio={ratio}
        mode={view}
        label="Photo in 3D. The arrow keys turn it."
        start={TURN}
        scale={scale}
        shift={isWaiting ? "0cqw" : `${SHIFT.cqw}cqw`}
        depth={`${DEPTH.rem}rem`}
        pad="clamp(0.625rem, 3cqw, 1.5rem)"
        canTurn={!isWaiting}
        className="h-80 max-lg:[@media(min-height:36rem)]:h-[min(50svh,20rem)] lg:h-[min(39rem,calc(100svh-9.5rem))] lg:min-h-96"
        tools={
          hasObjects ? (
            <>
              <Choice label="View" options={VIEWS} value={view} onChange={chooseView} />
              {is3d && <Lift value={lift} onChange={setLift} />}
            </>
          ) : undefined
        }
      >
        {address === null ? (
          <div className="stage-layer inset-0 grid place-items-center rounded-code bg-idle-band text-ink-soft shadow-lift">
            <Icon name="photo" className="size-1/4" />
          </div>
        ) : (
          <Scene
            address={address}
            objects={objects}
            heights={heights}
            labels={labels}
            measurePhoto={measurePhoto}
            is3d={is3d}
            selected={selected}
            isShown={isShown}
            checks={checks}
            onSelect={onSelect}
            onBroken={() => {
              setIsBroken(true);
            }}
          />
        )}
        {isWaiting && address !== null && <div className="stage-light" />}
      </Stage>
      {hasObjects && is3d && (
        <p className="py-2 text-small text-ink-soft">
          The height only keeps the objects apart. It is not a real distance.
        </p>
      )}
    </>
  );
}

function Lift({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    // A phone has no space for it next to the other buttons.
    <label className="flex min-h-11 items-center gap-2.5 rounded-control bg-card px-3 font-semibold max-sm:hidden">
      Lift
      <input
        type="range"
        min="0.2"
        max="1.6"
        step="0.1"
        value={value}
        onChange={(event) => {
          onChange(event.target.valueAsNumber);
        }}
        className="h-11 w-16 cursor-pointer xl:w-24 accent-signal"
      />
    </label>
  );
}

interface SceneProps extends Omit<AnnotatedPhotoProps, "image" | "isWaiting"> {
  address: string;
  /** From 0 to 1, by number. */
  heights: ReadonlyMap<number, number>;
  labels: Label[];
  measurePhoto: React.RefCallback<HTMLDivElement>;
  is3d: boolean;
  onBroken: () => void;
}

function Scene({
  address,
  objects,
  heights,
  labels,
  measurePhoto,
  is3d,
  selected,
  isShown,
  checks,
  onSelect,
  onBroken,
}: SceneProps) {
  const isFaint = (item: NumberedObject) =>
    selected === null ? !isShown(item) : selected !== item.number;
  const strength = (item: NumberedObject) => (isFaint(item) ? "opacity-25" : "opacity-100");
  const toggle = (item: NumberedObject) => {
    onSelect(selected === item.number ? null : item.number);
  };

  const heightOf = ({ number }: NumberedObject) => heights.get(number) ?? 0;
  const fromLow = objects.toSorted((a, b) => heightOf(a) - heightOf(b));
  const chosen = objects.find(({ number }) => number === selected);
  /** Comes out of the photo. */
  const raised = is3d ? chosen : undefined;

  return (
    <>
      <div
        ref={measurePhoto}
        className="stage-layer inset-0 overflow-hidden rounded-code bg-idle-band shadow-lift"
        onClick={() => {
          onSelect(null);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- The Image service already made this copy, and its link expires. */}
        <img
          src={address}
          alt="The analyzed photo"
          draggable={false}
          className={`size-full transition-[filter] duration-500 ${is3d && objects.length > 0 ? (raised ? "brightness-85 grayscale-70" : "brightness-60 grayscale-90") : ""}`}
          onError={onBroken}
        />
        {is3d &&
          objects.map((item) => (
            <div
              key={item.number}
              className={`absolute bg-[#000]/45 shadow-[0_0_1rem_0.5rem_rgb(0_0_0/0.45)] transition-opacity duration-500 ${isFaint(item) || raised ? "opacity-0" : ""}`}
              style={placeOf(item)}
            />
          ))}
      </div>
      {fromLow.map((item) => {
        const { number } = item;
        return (
          <div
            key={number}
            data-box={number}
            onClick={() => {
              toggle(item);
            }}
            className={`stage-layer cursor-pointer border-2 bg-origin-border bg-no-repeat starting:transform-[translateZ(0)] ${
              selected === number
                ? "shadow-[0_0_0_1.5px_#fff,0_0_0_2.5px_#000]"
                : "shadow-[0_0_0_1px_rgb(0_0_0/0.55)]"
            } ${isNotThere(item.object.id, checks) ? "border-dashed" : ""} ${strength(item)}`}
            style={{
              borderColor: item.color,
              ...placeOf(item),
              ...(is3d && cutOut(address, item)),
              ...css({
                "--height": heightOf(item),
                "--raise": raised === item ? `${RAISE}rem` : "0rem",
              }),
            }}
          />
        );
      })}
      {raised && <Threads item={raised} height={heightOf(raised)} />}
      {/* The numbers come after all boxes, so no line goes through them. */}
      {objects.map((item, index) => {
        const { number } = item;
        const label = labels[index];
        const tagHeight = chosen === item ? CHOSEN_TAG_HEIGHT : TAG_HEIGHT;
        return (
          <span
            key={number}
            aria-hidden="true"
            data-tag={number}
            onClick={() => {
              toggle(item);
            }}
            className={`stage-label max-w-[45cqw] cursor-pointer truncate text-center font-bold whitespace-nowrap text-[#000] tabular-nums outline outline-[#000]/55 ${
              chosen === item ? "px-1.5 text-small" : "text-[0.75rem]"
            } ${selected === number ? "z-1" : ""} ${strength(item)}`}
            style={{
              backgroundColor: item.color,
              minWidth: `${tagWidth(number)}rem`,
              height: `${tagHeight}rem`,
              lineHeight: `${tagHeight}rem`,
              ...css({
                "--height": heightOf(item),
                "--raise": raised === item ? `${RAISE}rem` : "0rem",
                // Closer to the eye than every box, and the chosen one closer than the others.
                "--near": chosen === item ? 0.85 : 0.7,
                "--label-x": label?.x ?? 0,
                "--label-y": label?.y ?? 0,
                "--label-from": label?.fromRight ? "-100%" : "0%",
                "--label-size": label?.size ?? 1,
              }),
            }}
          >
            {number}
            {chosen === item && ` ${readable(nameOf(item.object, checks))}`}
          </span>
        );
      })}
    </>
  );
}

const placeOf = ({ object: { box } }: NumberedObject) => ({
  left: percent(box.x),
  top: percent(box.y),
  width: percent(box.width),
  height: percent(box.height),
});

/** The same part of the photo as the one below the box. */
function cutOut(address: string, { object: { box } }: NumberedObject): React.CSSProperties {
  const position = (start: number, size: number) => percent(size < 1 ? start / (1 - size) : 0);
  return {
    backgroundImage: `url(${JSON.stringify(address)})`,
    backgroundSize: `${percent(1 / box.width)} ${percent(1 / box.height)}`,
    backgroundPosition: `${position(box.x, box.width)} ${position(box.y, box.height)}`,
  };
}

/** Lines from the corners of a chosen object to its place on the photo. */
function Threads({ item: { object, color }, height }: { item: NumberedObject; height: number }) {
  const { x, y, width, height: tall } = object.box;
  return [
    [x, y],
    [x + width, y],
    [x, y + tall],
    [x + width, y + tall],
  ].map(([left = 0, top = 0], index) => (
    <div
      key={index}
      className="absolute h-0.5 origin-left transform-[rotateY(-90deg)] opacity-80 transition-[width] duration-700 starting:w-0!"
      style={{
        backgroundColor: color,
        left: percent(left),
        top: percent(top),
        width: `calc(var(--depth) * ${height} + ${RAISE}rem)`,
      }}
    />
  ));
}

interface Sizes {
  photo: Size;
  stage: Size;
  /** How far the eye is from the screen. */
  eye: number;
  rem: number;
}

/** Small boxes lift highest, so a big box never covers them. */
function findHeights(objects: NumberedObject[], lift: number): ReadonlyMap<number, number> {
  const area = ({ object: { box } }: NumberedObject) => box.width * box.height;
  const bySize = objects.toSorted((a, b) => area(b) - area(a));
  return new Map(
    bySize.map(({ number }, rank) => [
      number,
      lift * (bySize.length > 1 ? 0.12 + (0.88 * rank) / (bySize.length - 1) : 0.6),
    ]),
  );
}

/** How large the scene is, and where the numbers go. */
function arrange(
  objects: NumberedObject[],
  heights: ReadonlyMap<number, number>,
  { photo, stage, eye, rem }: Sizes,
  view: StageMode,
  selected: number | null,
): { scale: number; labels: Label[] } {
  if (photo.width === 0) return { scale: SCALE, labels: [] };
  const tags = objects.map(({ number }) => ({
    width: tagWidth(number) * rem,
    height: TAG_HEIGHT * rem,
  }));
  if (view === "flat") {
    const boxes = objects.map(({ object }) => object.box);
    const labels = placeTags(boxes, photo, tags).map(({ x, y }, index) => {
      // The chosen one also shows its name. On the right side of the photo it grows to the left.
      const fromRight = objects[index]?.number === selected && x > photo.width * 0.6;
      const width = fromRight ? (tags[index]?.width ?? 0) : 0;
      return { x: (x + width) / photo.width, y: y / photo.height, fromRight, size: 1 };
    });
    return { scale: SCALE, labels };
  }
  const depth = Math.min(DEPTH.rem * rem, (DEPTH.cqw / 100) * stage.width);
  const pieces = objects.map(({ number, object: { box } }) => ({
    box,
    height: (heights.get(number) ?? 0) * depth,
  }));
  const shift = (SHIFT.cqw / 100) * stage.width;
  const largest = { turn: TURN, eye, scale: SCALE, shift };
  // With space for a chosen object, so the scene does not change its size when a person chooses.
  const corners = [
    { box: { x: 0, y: 0, width: 1, height: 1 }, height: 0 },
    ...pieces.map(({ box, height }) => ({ box, height: height + RAISE * rem })),
  ].flatMap(({ box, height }) =>
    [box.x, box.x + box.width].flatMap((x) =>
      [box.y, box.y + box.height].map((y) => ({
        x: (x - 0.5) * photo.width,
        y: (y - 0.5) * photo.height,
        z: height,
      })),
    ),
  );
  const scale = fitScale(corners, stage, EDGE * rem, largest);
  return { scale, labels: placeTagsIn3d(pieces, photo, stage, tags, { ...largest, scale }) };
}

/** The sizes on this screen, in pixels, of the element that gets the first value as its ref. */
function useSizes(): [React.RefCallback<HTMLDivElement>, Sizes] {
  const [sizes, setSizes] = useState<Sizes>({
    photo: { width: 0, height: 0 },
    stage: { width: 0, height: 0 },
    eye: 0,
    rem: 16,
  });
  const measurePhoto = useCallback((element: HTMLDivElement | null) => {
    const stage = element?.closest(".stage");
    if (!element || !stage) return;
    const measure = () => {
      setSizes({
        photo: { width: element.offsetWidth, height: element.offsetHeight },
        stage: { width: stage.clientWidth, height: stage.clientHeight },
        eye: parseFloat(getComputedStyle(stage).perspective),
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(stage);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [measurePhoto, sizes];
}
