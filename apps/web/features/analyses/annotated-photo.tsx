import type { Image } from "@vie/contracts";
import { useCallback, useState } from "react";
import { Choice } from "../../ui/choice";
import { Icon } from "../../ui/icon";
import { Notice } from "../../ui/notice";
import { Stage } from "../../ui/stage";
import { nameInWords, type NumberedObject } from "./describe-analysis";
import { type Area, placeNames, placeTags, type Size } from "./place-tags";
import { type Label, placeTagsIn3d } from "./place-tags-in-3d";
import { type Checks, isNotThere, nameOf } from "./use-checks";
import { usePhotoView } from "./use-photo-view";
import { fitScale } from "./view-in-3d";

const VIEWS = [
  ["objects", "Objects"],
  ["photo", "Photo"],
  ["3d", "3D"],
] as const;

/** In rem, so a label grows with the text. */
const TAG = { height: 1, text: 0.75 };
/** On a large flat photo there is space for names. */
const NAMED_TAG = { height: 1.2, text: 0.8125 };
/** Of an object that a person chose. */
const CHOSEN_TAG = { height: 1.4, text: 0.9375 };
const numberWidth = (number: number): number => 0.35 + 0.45 * String(number).length;
/** Left and right of a name together. */
const NAME_PAD = 0.75;
/** On a smaller photo, in rem, names would cover too much. Then only the numbers are there. */
const NAMES_FROM = 34;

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
  /** One object, or a whole group. */
  selected: readonly number[];
  /** The one that a mouse points at, here or in the list. */
  pointed: number | null;
  onPoint: (number: number | null) => void;
  /** The filter hides the others. */
  isShown: (item: NumberedObject) => boolean;
  /** What a person said about the objects. */
  checks: Checks;
  onSelect: (numbers: readonly number[]) => void;
  /** What the picture is, for screen readers. */
  alt?: string;
}

/**
 * The photo with a mark and a name for every object, flat or in 3D. What a person chooses stays
 * bright, and the rest goes dark. For screen readers it is one picture, because the list next to it
 * says the same in words.
 */
export function AnnotatedPhoto({
  image,
  objects,
  isWaiting,
  selected,
  pointed,
  onPoint,
  isShown,
  checks,
  onSelect,
  alt = "The analyzed photo",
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
  const view = isWaiting ? "3d" : hasObjects ? chosenView : "photo";
  const is3d = view === "3d";
  const isVisible = (item: NumberedObject) =>
    selected.length > 0
      ? selected.includes(item.number)
      : view === "3d" || (view === "objects" && isShown(item));
  const heights = findHeights(objects, lift);
  const nameIn = ({ object }: NumberedObject) => nameInWords(nameOf(object, checks));
  const { scale, labels } = is3d
    ? arrangeIn3d(objects, heights, sizes)
    : { scale: SCALE, labels: arrange(objects.filter(isVisible), sizes, selected.length, nameIn) };
  return (
    <div style={css({ "--photo-ratio": ratio })}>
      <Stage
        ratio={ratio}
        mode={is3d ? "3d" : "flat"}
        label="Photo in 3D. The arrow keys turn it."
        start={TURN}
        scale={scale}
        shift={isWaiting ? "0cqw" : `${SHIFT.cqw}cqw`}
        depth={`${DEPTH.rem}rem`}
        pad={is3d || !hasObjects ? "clamp(0.625rem, 3cqw, 1.5rem)" : "0px"}
        canTurn={!isWaiting}
        className={hasObjects && !is3d ? FRAME : hasObjects ? FRAME_IN_3D : FRAME_ALONE}
        toolsOnTop={!is3d}
        tools={
          hasObjects ? (
            <>
              {/* The same element in every view, so it keeps the focus. */}
              <div
                data-over-photo
                // A small photo needs its space for what a person chose.
                className={selected.length > 0 && !is3d ? "max-sm:not-focus-within:hidden" : ""}
              >
                <Choice label="View" options={VIEWS} value={view} onChange={chooseView} />
              </div>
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
            isVisible={isVisible}
            canChoose={(item) => view !== "photo" && isShown(item)}
            nameIn={nameIn}
            sizes={sizes}
            selected={selected}
            pointed={pointed}
            onPoint={onPoint}
            checks={checks}
            onSelect={onSelect}
            alt={alt}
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
    </div>
  );
}

/** The photo fills it. A tall photo has space at its sides instead of taking the whole screen. */
const FRAME =
  "aspect-(--photo-ratio) max-h-[max(42svh,14rem)] w-full lg:max-h-[max(100svh-16rem,20rem)]";
const FRAME_IN_3D =
  "h-80 max-lg:[@media(min-height:36rem)]:h-[min(50svh,20rem)] lg:h-[min(32rem,calc(100svh-21rem))] lg:min-h-80";
/** Without a list of objects next to it. */
const FRAME_ALONE =
  "h-80 max-lg:[@media(min-height:36rem)]:h-[min(50svh,20rem)] lg:h-[min(39rem,calc(100svh-9.5rem))] lg:min-h-96";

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

interface SceneProps extends Omit<AnnotatedPhotoProps, "image" | "isWaiting" | "isShown"> {
  address: string;
  /** From 0 to 1, by number. */
  heights: ReadonlyMap<number, number>;
  labels: Labels;
  measurePhoto: React.RefCallback<HTMLDivElement>;
  is3d: boolean;
  isVisible: (item: NumberedObject) => boolean;
  /** On the photo. */
  canChoose: (item: NumberedObject) => boolean;
  nameIn: (item: NumberedObject) => string;
  sizes: Sizes;
  alt: string;
  onBroken: () => void;
}

function Scene({
  address,
  objects,
  heights,
  labels,
  measurePhoto,
  is3d,
  isVisible,
  canChoose,
  nameIn,
  sizes,
  selected,
  pointed,
  onPoint,
  checks,
  onSelect,
  alt,
  onBroken,
}: SceneProps) {
  const isChosen = ({ number }: NumberedObject) => selected.includes(number);
  const heightOf = ({ number }: NumberedObject) => heights.get(number) ?? 0;
  const fromLow = objects.toSorted((a, b) => heightOf(a) - heightOf(b));
  const chosen = selected.length === 1 ? objects.find(isChosen) : undefined;
  /** Comes out of the photo. */
  const raised = is3d ? chosen : undefined;
  /** In 3D a filter does not hide the others, because their place would be empty. */
  const isFaint = (item: NumberedObject) =>
    !isVisible(item) || !(isChosen(item) || canChoose(item));
  const mouse = (item: NumberedObject) => ({
    onClick: () => {
      onSelect(selected.length === 1 && isChosen(item) ? [] : [item.number]);
    },
    ...pointing(item.number, onPoint),
  });

  return (
    <>
      <div
        ref={measurePhoto}
        className={`stage-layer inset-0 overflow-hidden bg-idle-band ${is3d ? "rounded-code shadow-lift" : ""}`}
        onClick={() => {
          onSelect([]);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- The Image service already made this copy, and its link expires. */}
        <img
          src={address}
          alt={alt}
          draggable={false}
          className={`size-full transition-[filter] duration-500 ${is3d && objects.length > 0 ? (raised ? "brightness-85 grayscale-70" : "brightness-60 grayscale-90") : ""}`}
          onError={onBroken}
        />
        {is3d ? (
          objects.map((item) => (
            <div
              key={item.number}
              className={`absolute bg-[#000]/45 shadow-[0_0_1rem_0.5rem_rgb(0_0_0/0.45)] transition-opacity duration-500 ${isFaint(item) || raised ? "opacity-0" : ""}`}
              style={placeOf(item)}
            />
          ))
        ) : (
          <div
            className={`absolute inset-0 bg-[#060a0c]/68 transition-opacity duration-250 ${selected.length > 0 ? "" : "opacity-0"}`}
          />
        )}
      </div>
      {fromLow.map((item) =>
        is3d ? (
          <div
            key={item.number}
            data-box={item.number}
            data-faint={isFaint(item) || undefined}
            {...mouse(item)}
            className={`stage-layer cursor-pointer border-2 bg-origin-border bg-no-repeat starting:transform-[translateZ(0)] ${
              isChosen(item)
                ? "shadow-[0_0_0_1.5px_#fff,0_0_0_2.5px_#000]"
                : "shadow-[0_0_0_1px_rgb(0_0_0/0.55)]"
            } ${isNotThere(item.object.id, checks) ? "border-dashed" : ""} ${isFaint(item) ? "opacity-25" : ""}`}
            style={{
              borderColor: item.color,
              ...placeOf(item),
              ...cutOut(address, item),
              ...css({
                "--height": heightOf(item),
                "--raise": raised === item ? `${RAISE}rem` : "0rem",
              }),
            }}
          />
        ) : (
          <div
            key={item.number}
            data-box={item.number}
            data-faint={isFaint(item) || undefined}
            data-whole={isChosen(item) || pointed === item.number || undefined}
            {...mouse(item)}
            className={`stage-layer corner-marks rounded-control bg-no-repeat ${
              canChoose(item) || isChosen(item) ? "cursor-pointer" : "pointer-events-none"
            } ${isNotThere(item.object.id, checks) ? "before:border-dashed" : ""} ${
              isFaint(item) && pointed !== item.number ? "opacity-0" : ""
            }`}
            // What is chosen shows its own part of the photo, above the dark one.
            style={{
              color: item.color,
              ...placeOf(item),
              ...(isChosen(item) && cutOut(address, item)),
            }}
          />
        ),
      )}
      {raised && <Threads item={raised} height={heightOf(raised)} />}
      {/* The numbers come after all boxes, so no line goes through them. */}
      {objects.map((item) => {
        const { number, color } = item;
        const isPointed = !is3d && pointed === number;
        const placed = labels.get(number);
        const label = isPointed && !placed?.hasName ? labelAlone(item, sizes, nameIn) : placed;
        if (!label && !is3d) return null;
        const hasName = is3d ? chosen === item : label?.hasName === true;
        const tag = chosen === item ? CHOSEN_TAG : (label?.tag ?? TAG);
        return (
          <span
            key={number}
            aria-hidden="true"
            data-tag={number}
            {...mouse(item)}
            className={`stage-label flex max-w-[45cqw] cursor-pointer overflow-hidden rounded-[0.25rem] bg-[#090e10]/82 font-semibold whitespace-nowrap text-[#fff] tabular-nums ${
              isChosen(item) || isPointed ? "z-1" : ""
            } ${is3d && isFaint(item) ? "pointer-events-none opacity-0" : ""}`}
            style={{
              height: `${tag.height}rem`,
              lineHeight: `${tag.height}rem`,
              fontSize: `${tag.text}rem`,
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
            <span
              data-mark
              className="shrink-0 text-center font-bold text-[#000]"
              style={{ backgroundColor: color, minWidth: `${numberWidth(number)}rem` }}
            >
              {number}
            </span>
            {hasName && (
              <>
                {" "}
                <span className="truncate px-1.5">{nameIn(item)}</span>
              </>
            )}
          </span>
        );
      })}
    </>
  );
}

/** Only for a mouse. A finger has nothing to point with before it chooses. */
export const pointing = (number: number, onPoint: (number: number | null) => void) => ({
  onPointerEnter: ({ pointerType }: React.PointerEvent) => {
    if (pointerType === "mouse") onPoint(number);
  },
  onPointerLeave: ({ pointerType }: React.PointerEvent) => {
    if (pointerType === "mouse") onPoint(null);
  },
});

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
  font: string;
  /** The buttons that lie on the photo. */
  buttons: Area[];
}

interface PlacedLabel extends Label {
  hasName: boolean;
  tag: typeof TAG;
}
/** By the number of the object. */
type Labels = ReadonlyMap<number, PlacedLabel>;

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

/** Every number gets a place first. Then names come next to them, as long as there is space. */
function arrange(
  items: NumberedObject[],
  sizes: Sizes,
  chosen: number,
  nameIn: (item: NumberedObject) => string,
): Labels {
  const { photo, rem, buttons } = sizes;
  if (photo.width === 0) return new Map();
  const [first] = items;
  // One chosen object always has its name.
  if (chosen === 1 && first) {
    return new Map([[first.number, labelAlone(first, sizes, nameIn, CHOSEN_TAG)]]);
  }
  const isWide = photo.width >= NAMES_FROM * rem;
  const tag = isWide ? NAMED_TAG : TAG;
  const boxes = items.map(({ object }) => object.box);
  const numbers = items.map(({ number }) => ({
    width: numberWidth(number) * rem,
    height: tag.height * rem,
  }));
  const places = placeTags(boxes, photo, numbers, buttons);
  const names =
    isWide || chosen > 0
      ? placeNames(
          boxes,
          photo,
          places.map((place, index) => ({ width: 0, height: 0, ...numbers[index], ...place })),
          items.map((item) => namedSize(item, sizes, nameIn, tag)),
          buttons,
        )
      : [];
  return new Map(
    items.map(({ number }, index) => {
      const name = names[index];
      const { x, y } = name ?? places[index] ?? { x: 0, y: 0 };
      return [number, { ...shareOf({ x, y }, photo), hasName: name != null, tag }];
    }),
  );
}

/** With its name, as if there were no other objects. */
function labelAlone(
  item: NumberedObject,
  sizes: Sizes,
  nameIn: (item: NumberedObject) => string,
  tag = NAMED_TAG,
): PlacedLabel {
  const { photo, buttons } = sizes;
  const size = namedSize(item, sizes, nameIn, tag);
  const [place] = placeTags([item.object.box], photo, [size], buttons);
  return { ...shareOf(place ?? { x: 0, y: 0 }, photo), hasName: true, tag };
}

const shareOf = ({ x, y }: { x: number; y: number }, photo: Size): Label => ({
  x: photo.width === 0 ? 0 : x / photo.width,
  y: photo.height === 0 ? 0 : y / photo.height,
  fromRight: false,
  size: 1,
});

/** In pixels, of a number with its name. */
function namedSize(
  item: NumberedObject,
  { photo, rem, font }: Sizes,
  nameIn: (item: NumberedObject) => string,
  tag: typeof TAG,
): Size {
  const text = widthOf(nameIn(item), `600 ${tag.text * rem}px ${font}`);
  const width = (numberWidth(item.number) * (tag.text / TAG.text) + NAME_PAD) * rem + text;
  // As wide as the CSS lets it be.
  return { width: Math.min(width, photo.width * 0.45), height: tag.height * rem };
}

let ruler: CanvasRenderingContext2D | null = null;

function widthOf(text: string, font: string): number {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return Infinity;
  ruler.font = font;
  return ruler.measureText(text).width;
}

/** How large the scene is, and where the numbers go. */
function arrangeIn3d(
  objects: NumberedObject[],
  heights: ReadonlyMap<number, number>,
  { photo, stage, eye, rem }: Sizes,
): { scale: number; labels: Labels } {
  if (photo.width === 0) return { scale: SCALE, labels: new Map() };
  const tags = objects.map(({ number }) => ({
    width: numberWidth(number) * rem,
    height: TAG.height * rem,
  }));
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
  const labels = placeTagsIn3d(pieces, photo, stage, tags, { ...largest, scale });
  return {
    scale,
    labels: new Map(
      labels.map((label, index) => [
        objects[index]?.number ?? 0,
        { ...label, hasName: false, tag: TAG },
      ]),
    ),
  };
}

/** The sizes on this screen, in pixels, of the element that gets the first value as its ref. */
function useSizes(): [React.RefCallback<HTMLDivElement>, Sizes] {
  const [sizes, setSizes] = useState<Sizes>({
    photo: { width: 0, height: 0 },
    stage: { width: 0, height: 0 },
    eye: 0,
    rem: 16,
    font: "sans-serif",
    buttons: [],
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
        font: getComputedStyle(element).fontFamily,
        buttons: findButtons(element, stage),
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

/** What lies on the photo, in pixels from its top left. */
function findButtons(photo: HTMLElement, stage: Element): Area[] {
  const buttons = stage.parentElement?.parentElement?.querySelector("[data-over-photo]");
  const area = buttons?.getBoundingClientRect();
  if (!area) return [];
  // From the stage, because the photo itself still moves when a person leaves 3D.
  const { left, top, width, height } = stage.getBoundingClientRect();
  return [
    {
      x: area.left - left - (width - photo.offsetWidth) / 2,
      y: area.top - top - (height - photo.offsetHeight) / 2,
      width: area.width,
      height: area.height,
    },
  ];
}
