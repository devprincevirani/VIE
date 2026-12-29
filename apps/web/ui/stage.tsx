"use client";

import { useEffect, useRef } from "react";
import { Button } from "./button";

export type StageMode = "flat" | "3d";

interface StageProps {
  /** Width divided by height of the scene. */
  ratio: number;
  mode: StageMode;
  /** What a screen reader says when a person comes to it with the keyboard. */
  label: string;
  /** How far the scene is turned at the start, in degrees. */
  start?: { x: number; y: number };
  /** The highest thing lifts this far, as a CSS length. */
  depth?: string;
  /** Leaves space around the scene when it is turned. */
  scale?: number;
  shift?: string;
  /** The height around which the scene turns. Half of the highest thing is the middle of the scene. */
  pivot?: number;
  pad?: string;
  /** More controls, next to the buttons that turn the scene. */
  tools?: React.ReactNode;
  /** They lie on the scene. Without this, they have their own line below it. */
  toolsOnTop?: boolean;
  /** False for a picture that is only there to look at. It then follows the mouse a little. */
  canTurn?: boolean;
  /** True for an object that a person can turn all the way around. It turns on a little when let go. */
  canSpin?: boolean;
  /** True on an area that already has the stage background. The scene may then come outside the stage. */
  bare?: boolean;
  /** Needs a height, such as "h-96". */
  className: string;
  /** Elements with the class "stage-layer" and their own --height. */
  children: React.ReactNode;
}

export const STAGE_GROUND =
  "bg-[radial-gradient(120%_90%_at_50%_30%,var(--color-stage),var(--color-stage-edge))]";

const FOLLOWS_DEGREES = 7;
const DEGREES_PER_PIXEL = 0.32;
/** A shorter move is a click. */
const DRAG_STARTS_AT_PIXELS = 5;
/** An object that is let go turns on for this long at its last speed, and slows down meanwhile. */
const GLIDE_MS = 220;
const GLIDE_MAX_PIXELS = 450;
/** As long as the transition of the scene in the CSS. */
const GLIDE_ENDS_AFTER_MS = 700;
/** A hand that waits this long before it lets go does not throw the object. */
const HAND_IS_STILL_MS = 60;
const KEYS: Record<string, [x: number, y: number] | undefined> = {
  ArrowLeft: [0, -10],
  ArrowRight: [0, 10],
  ArrowUp: [8, 0],
  ArrowDown: [-8, 0],
};

const between = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * Shows something in 3D that a person can turn: by dragging, with the arrow keys or with buttons.
 * The angle goes straight to the CSS, so turning does not draw everything in the scene again.
 */
export function Stage({
  ratio,
  mode,
  label,
  start = { x: 14, y: -32 },
  depth = "16rem",
  scale = 0.8,
  shift = "5cqw",
  pivot = 0,
  pad = "1.5rem",
  tools,
  toolsOnTop = false,
  canTurn = true,
  canSpin = false,
  bare = false,
  className,
  children,
}: StageProps) {
  const stage = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const angle = useRef(start);
  const drag = useRef<Drag>(null);
  const wasDragged = useRef(false);
  const glidesUntil = useRef(0);

  const show = ({ x, y }: { x: number; y: number }) => {
    scene.current?.style.setProperty("--turn-x", `${x}deg`);
    scene.current?.style.setProperty("--turn-y", `${y}deg`);
  };
  const turnTo = (x: number, y: number) => {
    angle.current = canSpin
      ? { x: between(-80, x, 80), y }
      : { x: between(-55, x, 70), y: between(-78, y, 78) };
    show(angle.current);
  };
  const turnBy = (x: number, y: number) => {
    stage.current?.removeAttribute("data-follows");
    turnTo(angle.current.x + x, angle.current.y + y);
  };

  useEffect(() => {
    show(angle.current);
  }, []);

  // A mouse that only moves over the stage turns it a little, and it goes back afterwards.
  const follow = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || prefersNoMotion()) return;
    if (event.timeStamp < glidesUntil.current) return;
    const area = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setAttribute("data-follows", "");
    show({
      x: angle.current.x - ((event.clientY - area.top) / area.height - 0.5) * FOLLOWS_DEGREES,
      y: angle.current.y + ((event.clientX - area.left) / area.width - 0.5) * FOLLOWS_DEGREES,
    });
  };
  const endDrag = () => {
    wasDragged.current = drag.current?.moved ?? false;
    drag.current = null;
    stage.current?.removeAttribute("data-turning");
  };
  const letGo = (event: React.PointerEvent<HTMLDivElement>) => {
    const { current } = drag;
    endDrag();
    if (!canSpin || !current?.moved || prefersNoMotion()) return;
    if (event.timeStamp - current.last.time > HAND_IS_STILL_MS) return;
    const glide = (speed: number) =>
      between(-GLIDE_MAX_PIXELS, speed * GLIDE_MS, GLIDE_MAX_PIXELS) * DEGREES_PER_PIXEL;
    glidesUntil.current = event.timeStamp + GLIDE_ENDS_AFTER_MS;
    turnBy(-glide(current.speed.down), glide(current.speed.right));
  };

  const is3d = mode === "3d";
  return (
    <div
      className={`relative flex flex-col ${bare ? "" : `overflow-hidden rounded-panel ${STAGE_GROUND}`} ${className}`}
    >
      <div
        ref={stage}
        data-mode={mode}
        className={`stage min-h-0 flex-1 overflow-visible rounded-panel -outline-offset-4 ${canTurn ? "" : "cursor-auto touch-auto"}`}
        style={
          {
            "--stage-ratio": ratio,
            "--stage-depth": depth,
            "--stage-scale": scale,
            "--stage-shift": shift,
            "--stage-pivot": pivot,
            "--stage-pad": pad,
          } as React.CSSProperties
        }
        {...(is3d && canTurn && { role: "group", tabIndex: 0, "aria-label": label })}
        onKeyDown={(event) => {
          // A drag with a finger has no click at its end, so the next click can come from a key.
          wasDragged.current = false;
          const step = KEYS[event.key];
          if (!is3d || !canTurn || !step || event.target !== event.currentTarget) return;
          event.preventDefault();
          turnBy(...step);
        }}
        onPointerDown={(event) => {
          wasDragged.current = false;
          if (!is3d || !canTurn || event.button !== 0) return;
          drag.current = {
            x: event.clientX,
            y: event.clientY,
            from: angle.current,
            moved: false,
            last: { x: event.clientX, y: event.clientY, time: event.timeStamp },
            speed: { right: 0, down: 0 },
          };
        }}
        onPointerMove={(event) => {
          if (!is3d) return;
          const { current } = drag;
          if (!current) {
            follow(event);
            return;
          }
          const right = event.clientX - current.x;
          const down = event.clientY - current.y;
          measureSpeed(current, event);
          if (!current.moved && Math.hypot(right, down) < DRAG_STARTS_AT_PIXELS) return;
          if (!current.moved) {
            current.moved = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            event.currentTarget.setAttribute("data-turning", "");
          }
          turnTo(
            current.from.x - down * DEGREES_PER_PIXEL,
            current.from.y + right * DEGREES_PER_PIXEL,
          );
        }}
        onPointerUp={letGo}
        onPointerCancel={endDrag}
        onPointerLeave={(event) => {
          if (drag.current?.moved) return;
          drag.current = null;
          event.currentTarget.removeAttribute("data-follows");
          show(angle.current);
        }}
        // The end of a drag is not a click on what lies under the mouse.
        onClickCapture={(event) => {
          if (!wasDragged.current) return;
          wasDragged.current = false;
          event.stopPropagation();
        }}
      >
        <div ref={scene} className="stage-scene">
          {children}
        </div>
      </div>
      {(tools !== undefined || (is3d && canTurn)) && (
        <div
          className={`z-1 flex flex-wrap items-center justify-between gap-2 ${toolsOnTop ? "absolute bottom-0 left-0 p-2 sm:p-3" : "relative px-3 pt-1 pb-3"}`}
        >
          {tools}
          {is3d && canTurn && (
            <div className="ml-auto flex flex-wrap rounded-[0.625rem] bg-card p-0.75">
              <Button
                tone="quiet"
                size="icon"
                icon="turn-left"
                aria-label="Turn left"
                onClick={() => {
                  turnBy(0, -15);
                }}
              />
              <Button
                tone="quiet"
                size="icon"
                icon="turn-right"
                aria-label="Turn right"
                onClick={() => {
                  turnBy(0, 15);
                }}
              />
              <Button
                tone="quiet"
                size="icon"
                icon="reset"
                aria-label="Back to the start"
                onClick={() => {
                  stage.current?.removeAttribute("data-follows");
                  // After full turns it takes the short way back.
                  const turns = Math.round((angle.current.y - start.y) / 360);
                  turnTo(start.x, start.y + turns * 360);
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface Drag {
  /** Where it started. */
  x: number;
  y: number;
  from: { x: number; y: number };
  moved: boolean;
  last: { x: number; y: number; time: number };
  /** In pixels per millisecond. */
  speed: { right: number; down: number };
}

function measureSpeed(drag: Drag, { clientX: x, clientY: y, timeStamp: time }: React.PointerEvent) {
  const passed = time - drag.last.time;
  if (passed <= 0) return;
  // Half of the speed before, because a single step of a mouse is not even.
  const mix = (before: number, pixels: number) => (before + pixels / passed) / 2;
  drag.speed = {
    right: mix(drag.speed.right, x - drag.last.x),
    down: mix(drag.speed.down, y - drag.last.y),
  };
  drag.last = { x, y, time };
}

function prefersNoMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
