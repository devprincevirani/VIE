import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Stage, type StageMode } from "./stage";

const start = { x: 10, y: -30 };
const onBoxClick = vi.fn();
let reducesMotion: boolean;

beforeEach(() => {
  reducesMotion = false;
  onBoxClick.mockClear();
  // jsdom has neither of these.
  vi.stubGlobal("matchMedia", () => ({ matches: reducesMotion }));
  HTMLElement.prototype.setPointerCapture = () => undefined;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open({
  mode = "3d",
  canTurn = true,
  canSpin = false,
}: { mode?: StageMode; canTurn?: boolean; canSpin?: boolean } = {}) {
  render(
    <Stage
      ratio={1.5}
      mode={mode}
      label="Example in 3D"
      start={start}
      canTurn={canTurn}
      canSpin={canSpin}
      className="h-96"
    >
      <button type="button" onClick={onBoxClick}>
        Box
      </button>
    </Stage>,
  );
}
const box = () => screen.getByRole("button", { name: "Box" });
const stage = () => screen.getByRole("group", { name: "Example in 3D" });
const angle = () => {
  const style = box().parentElement?.style;
  return [style?.getPropertyValue("--turn-x"), style?.getPropertyValue("--turn-y")];
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
/** What a browser sends when a person drags and lets go, with the click at the end. */
function drag(right: number, down: number) {
  const mouse = { pointerId: 1, pointerType: "mouse", button: 0 };
  fireEvent.pointerDown(box(), { ...mouse, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(box(), { ...mouse, clientX: 100 + right, clientY: 100 + down });
  fireEvent.pointerUp(box(), { ...mouse, clientX: 100 + right, clientY: 100 + down });
}

it("turns with the arrow keys, but not too far", () => {
  open();
  expect(angle()).toEqual(["10deg", "-30deg"]);
  fireEvent.keyDown(stage(), { key: "ArrowRight" });
  fireEvent.keyDown(stage(), { key: "ArrowUp" });
  expect(angle()).toEqual(["18deg", "-20deg"]);

  for (let time = 0; time < 30; time += 1) fireEvent.keyDown(stage(), { key: "ArrowLeft" });
  expect(angle()).toEqual(["18deg", "-78deg"]);
});

it("leaves the keys of what lies in it, and all other keys, alone", () => {
  open();
  fireEvent.keyDown(box(), { key: "ArrowRight" });
  expect(fireEvent.keyDown(stage(), { key: "PageDown" })).toBe(true);
  expect(angle()).toEqual(["10deg", "-30deg"]);
});

it("turns with buttons, and goes back to the start", () => {
  open();
  press("Turn right");
  press("Turn right");
  expect(angle()).toEqual(["10deg", "0deg"]);
  press("Turn left");
  expect(angle()).toEqual(["10deg", "-15deg"]);
  press("Back to the start");
  expect(angle()).toEqual(["10deg", "-30deg"]);
});

it("turns by dragging, and that is not a click on what lies under the mouse", () => {
  open();
  drag(100, 0);
  fireEvent.click(box());
  expect(angle()).toEqual(["10deg", "2deg"]);
  expect(onBoxClick).not.toHaveBeenCalled();

  // A hand is never completely still.
  drag(2, 2);
  fireEvent.click(box());
  expect(angle()).toEqual(["10deg", "2deg"]);
  expect(onBoxClick).toHaveBeenCalledTimes(1);
});

it("lets an object turn all the way around, and goes the short way back", () => {
  open({ canSpin: true });
  for (let time = 0; time < 40; time += 1) fireEvent.keyDown(stage(), { key: "ArrowRight" });
  for (let time = 0; time < 40; time += 1) fireEvent.keyDown(stage(), { key: "ArrowUp" });
  expect(angle()).toEqual(["80deg", "370deg"]);
  press("Back to the start");
  expect(angle()).toEqual(["10deg", "330deg"]);
});

it("turns an object on when a person throws it, but not when the hand stops first", () => {
  /** 100 pixels to the right in 50 milliseconds, and then a wait. */
  const throwIt = (wait: number) => {
    const send = (type: string, clientX: number, time: number) => {
      const event = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY: 100 });
      Object.defineProperties(event, {
        timeStamp: { value: time },
        pointerType: { value: "mouse" },
      });
      fireEvent(box(), event);
    };
    send("pointerdown", 100, 1000);
    for (let step = 1; step <= 5; step += 1) {
      send("pointermove", 100 + step * 20, 1000 + step * 10);
    }
    send("pointerup", 200, 1050 + wait);
    return parseFloat(angle()[1] ?? "");
  };
  open({ canSpin: true });
  expect(throwIt(200)).toBe(2);
  press("Back to the start");
  const thrown = throwIt(0);
  expect(thrown).toBeGreaterThan(60);
  expect(thrown).toBeLessThan(180);

  reducesMotion = true;
  press("Back to the start");
  expect(throwIt(0)).toBe(2);

  cleanup();
  reducesMotion = false;
  open();
  expect(throwIt(0)).toBe(2);
});

it("can be used with the keyboard after a drag that had no click at its end", () => {
  open();
  drag(100, 0);
  fireEvent.keyDown(box(), { key: "Enter" });
  fireEvent.click(box());
  expect(onBoxClick).toHaveBeenCalledTimes(1);
});

it("does not turn in the flat view", () => {
  open({ mode: "flat" });
  expect(screen.queryByRole("group")).toBeNull();
  expect(screen.queryByRole("button", { name: "Turn left" })).toBeNull();
  drag(100, 50);
  fireEvent.click(box());
  expect(angle()).toEqual(["10deg", "-30deg"]);
  expect(onBoxClick).toHaveBeenCalledTimes(1);
});

it("only follows the mouse when it is just a picture, and not when a person wants no motion", () => {
  open({ canTurn: false });
  expect(screen.queryByRole("group")).toBeNull();
  expect(screen.queryByRole("button", { name: "Turn left" })).toBeNull();
  box().getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
  const scene = box().parentElement?.parentElement;
  if (!scene) throw new Error("There is no stage");
  scene.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);

  fireEvent.pointerMove(box(), { pointerType: "mouse", clientX: 100, clientY: 50 });
  expect(angle()).toEqual(["10deg", "-26.5deg"]);
  fireEvent.pointerLeave(scene);
  expect(angle()).toEqual(["10deg", "-30deg"]);

  reducesMotion = true;
  fireEvent.pointerMove(box(), { pointerType: "mouse", clientX: 100, clientY: 50 });
  expect(angle()).toEqual(["10deg", "-30deg"]);
});
