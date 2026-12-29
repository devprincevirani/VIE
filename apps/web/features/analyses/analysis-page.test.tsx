import type { AiModel, Analysis, Image } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANNA, AsAdmin, AsUser } from "../accounts/fake-accounts";
import { CAREFUL, GROQ, LOCAL, savedAis } from "../ai-models/fake-ai-models";
import { AnalysisPage } from "./analysis-page";
import { forgetChecks } from "./use-checks";
import { ASK_AGAIN_AFTER_MS } from "./follow-analysis";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const ID = "0199a3c2-5b1e-7c44-9d0a-3f6e2b7a1c01";
const IMAGE_ID = "0199a3c1-2222-7aaa-8bbb-000000000002";
const EXECUTION_ID = "0199a3c3-3333-7aaa-8bbb-000000000003";
const PROFILE_ID = "0199a3c4-4444-7aaa-8bbb-000000000004";
const START = "2026-12-26T10:00:00.000Z";

function image(changes: Partial<Image> = {}): Image {
  return {
    id: IMAGE_ID,
    status: "ready",
    file_name: "kitchen.jpg",
    width: 1200,
    height: 800,
    rejected_reason: null,
    display_url: "/files/copies/kitchen/display.jpg",
    thumbnail_url: "/files/copies/kitchen/thumbnail.jpg",
    created_at: START,
    ...changes,
  };
}

function object(label: string, x: number, attributes = {}): Analysis["images"][0]["objects"][0] {
  return {
    id: crypto.randomUUID(),
    label,
    attributes,
    box: { x, y: 0.1, width: 0.2, height: 0.3 },
    outline: null,
    confidence: null,
    execution_id: EXECUTION_ID,
  };
}

function analysis(changes: Partial<Analysis> = {}, objects = [object("sink", 0.5)]): Analysis {
  return {
    contract_version: "1.0",
    id: ID,
    status: "completed",
    ai: "local",
    ai_name: "Local AI – Fast",
    profile: { id: PROFILE_ID, name: "Renovation", version: 1 },
    images: [{ id: IMAGE_ID, classifications: [], objects, texts: [] }],
    data: null,
    executions: [
      {
        id: EXECUTION_ID,
        task: "detect",
        model: "LFM3-VL-2B-Q4",
        revision: null,
        status: "completed",
        used_fallback: false,
        latency_ms: 65_000,
      },
    ],
    validation: { schema_valid: true, rule_violations: [] },
    review: { status: "not_required", reasons: [] },
    error: null,
    created_at: START,
    started_at: START,
    finished_at: "2026-12-26T10:01:05.000Z",
    ...changes,
  };
}

const problem = (status: number, code: string, detail: string, more = {}) =>
  Response.json(
    { type: "about:blank", title: "Problem", status, code, detail, request_id: "test", ...more },
    { status },
  );

const parse = (text: string): unknown => JSON.parse(text);

/** What each address answers. A test changes these. */
let answers: Record<"analysis" | "image" | "create" | "delete", () => Response>;
let ais: AiModel[];
const requests: { path: string; method: string; body: unknown }[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(START) });
  ais = [LOCAL, CAREFUL, GROQ];
  answers = {
    analysis: () => Response.json(analysis()),
    image: () => Response.json(image()),
    create: () => Response.json(analysis({ id: IMAGE_ID }), { status: 202 }),
    delete: () => new Response(null, { status: 204 }),
  };
  // jsdom has no layout, no scrolling and no dialogs.
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal("fetch", (path: string, options: RequestInit = {}) => {
    const { method = "GET", body } = options;
    requests.push({
      path,
      method,
      body: typeof body === "string" ? parse(body) : undefined,
    });
    if (method === "POST") return Promise.resolve(answers.create());
    if (path === "/api/v1/ai-models") return Promise.resolve(Response.json(savedAis(...ais)));
    if (method === "DELETE") return Promise.resolve(answers.delete());
    return Promise.resolve(path.includes("/images/") ? answers.image() : answers.analysis());
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  forgetChecks();
  requests.length = 0;
  push.mockClear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open(wrapper = AsAdmin) {
  render(<AnalysisPage id={ID} />, { wrapper });
  await wait(0);
}

const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const listed = () => screen.getAllByRole("listitem").map(({ textContent }) => textContent);
const light = () => document.querySelector(".stage-light") !== null;
/** jsdom cannot open the menu of the filter. The browser tests do that. */
const choose = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name, hidden: true }));
};
const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
const boxes = () => [...document.querySelectorAll<HTMLElement>("[data-box]")];
/** The numbers of the marks that nobody sees now. */
const faded = () =>
  boxes()
    .filter((box) => "faint" in box.dataset)
    .map((box) => box.dataset["box"]);

describe("a finished analysis", () => {
  it("lists every object, with the same number as its box on the photo", async () => {
    const objects = [
      object("window", 0.6),
      object("ceiling_light", 0.4, { condition: "good" }),
      object("window", 0.1),
    ];
    answers.analysis = () => Response.json(analysis({}, objects));
    await open();

    expect(title()).toBe("3 objects found");
    // The windows are a group, so they come first.
    expect(listed()).toEqual(["2Window", "3Window", "1Ceiling lightCondition: Good"]);
    // The windows are numbered from left to right.
    const left = boxes().map((box) => `${box.dataset["box"]}: ${box.style.left}`);
    expect(left.toSorted()).toEqual(["1: 40%", "2: 10%", "3: 60%"]);
    expect(screen.getByRole("img").getAttribute("src")).toBe("/files/copies/kitchen/display.jpg");
  });

  it("shows only the chosen object, and all of them again after a second press", async () => {
    answers.analysis = () =>
      Response.json(analysis({}, [object("door", 0.1), object("sink", 0.5)]));
    await open();
    const sink = screen.getByRole("button", { name: /Sink/ });

    fireEvent.click(sink);
    expect(sink.getAttribute("aria-pressed")).toBe("true");
    expect(faded()).toEqual(["1"]);
    fireEvent.click(sink);
    expect(faded()).toEqual([]);
  });

  it("says which AI looked at the photo and how long it took", async () => {
    await open();
    expect(screen.getByText("Local AI – Fast")).toBeTruthy();
    expect(screen.getByText("1 min 5 s")).toBeTruthy();
    // Most people do not need the exact model, so it is with the data.
    expect(screen.queryByText("LFM3-VL-2B-Q4")).toBeNull();
    press("Data");
    expect(screen.getByText("LFM3-VL-2B-Q4")).toBeTruthy();
    press("Result");
    expect(listed()).toEqual(["1Sink"]);
    // It comes with VIE, so there is no version to know about.
    expect(screen.getByText("Renovation")).toBeTruthy();
  });

  it("says so when nothing was found, and stops asking", async () => {
    answers.analysis = () => Response.json(analysis({}, []));
    await open();
    expect(title()).toBe("Nothing found");
    const before = requests.length;
    await wait(ASK_AGAIN_AFTER_MS * 5);
    expect(requests.length).toBe(before);
  });
});

describe("the list and the data", () => {
  const objects = [
    object("door", 0.1, { condition: "worn" }),
    object("sink", 0.3, { condition: "damaged" }),
    object("wall", 0.5, { condition: "worn" }),
  ];
  beforeEach(() => {
    answers.analysis = () => Response.json(analysis({}, objects));
  });

  it("shows only the objects with one attribute value, in the list and on the photo", async () => {
    await open();
    // The bar has everything that a person can choose, so there is no menu.
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
    press(/Sink/);
    press("Worn 2");
    expect(screen.getByRole("button", { name: "Worn 2" }).ariaPressed).toBe("true");
    expect(listed()).toEqual(["1DoorCondition: Worn", "3WallCondition: Worn"]);
    expect(faded()).toEqual(["2"]);

    press("Clear the filter");
    expect(listed()).toHaveLength(3);
    // The most common value comes first.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Worn 2" }));
    expect(screen.queryByRole("button", { name: "Clear the filter" })).toBeNull();
    press("Damaged 1");
    press("Damaged 1");
    expect(listed()).toHaveLength(3);
  });

  it("shows real colors when the values are colors, and blue when they are not", async () => {
    const paints = () =>
      [...document.querySelectorAll<HTMLElement>("[aria-label^='Show only one'] button")].map(
        (button) => button.querySelector("span")?.style.background,
      );
    await open();
    expect(paints()).toEqual(["", ""]);

    cleanup();
    const colors = ["brown", "brown", "white"].map((color, index) =>
      object(`part_${index}`, 0.1 * index, { color, condition: "good" }),
    );
    answers.analysis = () => Response.json(analysis({}, colors));
    await open();
    expect(paints()).toEqual(["rgb(128, 83, 47)", "rgb(255, 255, 255)"]);
    // The details of one object have the same square, and only next to its color.
    press("Check the objects");
    const squares = screen
      .getAllByRole("definition")
      .map((value) => value.querySelector<HTMLElement>("[aria-hidden]")?.style.background);
    expect(squares).toEqual(["rgb(128, 83, 47)", undefined]);
  });

  it("has a menu for the other attributes, when there are any", async () => {
    const size = (width: string, condition: string) => ({ condition, width });
    answers.analysis = () =>
      Response.json(
        analysis({}, [
          object("door", 0.1, size("80", "worn")),
          object("sink", 0.3, size("60", "good")),
          object("wall", 0.5, size("80", "good")),
        ]),
      );
    await open();
    choose("80 2");
    expect(screen.getByRole("button", { name: "Filter, Width: 80" })).toBeTruthy();
    expect(faded()).toEqual(["2"]);
    choose("All objects 3");
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(faded()).toEqual([]);
  });

  it("has no filters when no object has an attribute", async () => {
    answers.analysis = () => Response.json(analysis({}, [object("door", 0.1)]));
    await open();
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
  });

  it("shows and copies the objects as other software gets them", async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await open();
    press("Data");
    press("JSON");
    const text = screen.getByRole("region", { name: "Objects as JSON" }).textContent;
    expect(parse(text)).toEqual(objects);
    press("Copy");
    await wait(0);
    expect(writeText).toHaveBeenCalledWith(text);
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("says what to do when the browser does not let it copy", async () => {
    vi.stubGlobal("navigator", {});
    await open();
    press("Data");
    press("JSON");
    press("Copy");
    await wait(0);
    expect(screen.getByText(/The text is selected/)).toBeTruthy();
    expect(window.getSelection()?.toString()).toContain('"label": "door"');
  });
});

describe("an answer to a person's own template", () => {
  const door = { x: 0.1, y: 0.1, width: 0.2, height: 0.3 };
  const hood = { x: 0.5, y: 0.1, width: 0.2, height: 0.3 };
  const data = {
    vehicleType: "SUV",
    license_plate: null,
    "Can it drive": true,
    damages: [
      { part: "hood", severity: "high", place: hood },
      { part: "door", severity: "low", place: door },
    ],
    warnings: [],
    paint: { mainColor: "red", layers: 2, is_new: false },
  };
  const answer = (
    changes: Partial<Analysis> = {},
    objects = [object("hood", 0.5), object("door", 0.1)],
  ) =>
    analysis(
      {
        profile: { id: PROFILE_ID, name: "Vehicle damage", version: 2 },
        data,
        ...changes,
      },
      objects,
    );
  const words = () => screen.getByRole("region", { name: "Answer in words" });
  const values = () =>
    [...document.querySelectorAll("section dl > div")].map(
      (row) => `${row.querySelector("dt")?.textContent}: ${row.querySelector("dd")?.textContent}`,
    );

  beforeEach(() => {
    answers.analysis = () => Response.json(answer());
  });

  it("shows its objects like every other result, and the rest next to the photo", async () => {
    await open();
    expect(title()).toBe("2 objects found");
    // In the order of the answer, not by the alphabet.
    expect(listed()).toEqual(["1HoodSeverity: High", "2DoorSeverity: Low"]);
    expect(values()).toEqual([
      "Vehicle type: SUV",
      "License plate: Not visible",
      "Can it drive: Yes",
      "Warnings: None",
      "Main color: red",
      "Layers: 2",
      "Is new: No",
    ]);
    const about = within(screen.getByRole("region", { name: "About the photo" }));
    expect(about.getByRole("heading", { level: 3 }).textContent).toBe("Paint");
    expect(about.queryByText(/Hood|Door/i)).toBeNull();
    expect(screen.queryByText(/Show on photo/)).toBeNull();
  });

  it("shows the color of a code everywhere that the code is", async () => {
    const parts = [
      { name: "lamp", color: "#37363b", place: door },
      { name: "sofa", color: "#285981", place: hood },
    ];
    answers.analysis = () =>
      Response.json(
        answer({ data: { floor: { color: "#a88d72", finish: "oak" }, parts } }, [
          object("lamp", 0.1),
          object("sofa", 0.5),
        ]),
      );
    await open();
    const paintNextTo = (text: string) =>
      screen
        .getAllByText((_, element) => element?.textContent.trim() === text)
        .map((element) => element.querySelector<HTMLElement>("[aria-hidden]")?.style.background)
        .find((paint) => paint !== undefined);
    expect(paintNextTo("#a88d72")).toBe("rgb(168, 141, 114)");
    expect(paintNextTo("oak")).toBeUndefined();
    press("Check the objects");
    expect(paintNextTo("#37363b")).toBe("rgb(55, 54, 59)");
    press("Data");
    expect(paintNextTo("#285981")).toBe("rgb(40, 89, 129)");
  });

  it("has groups, filters and checks, like every other result", async () => {
    const place = (x: number) => ({ x, y: 0.1, width: 0.2, height: 0.3 });
    const parts = [
      { name: "coffee table", color: "red", condition: "worn", place: place(0.1) },
      { name: "lamp", color: "blue", condition: "good", place: place(0.3) },
      { name: "Coffee table", color: "green", condition: "worn", place: place(0.5) },
    ];
    answers.analysis = () =>
      Response.json(
        answer(
          { data: { parts } },
          parts.map(({ name, place: { x } }) => object(name, x)),
        ),
      );
    await open();
    // A card has the attribute of the bar. The same names stand together.
    expect(listed()).toEqual([
      "1Coffee tableCondition: Worn",
      "2Coffee tableCondition: Worn",
      "3LampCondition: Good",
    ]);
    // Every color is there only once, so a choice for each would not help.
    expect(screen.queryByRole("group", { name: /Color/, hidden: true })).toBeNull();
    const condition = within(screen.getByRole("group", { name: "Show only one condition" }));
    const choices = condition.getAllByRole("button");
    expect(choices.map(({ textContent }) => textContent)).toEqual(["Worn 2", "Good 1"]);
    press("Coffee table 2 Select all");
    expect(faded()).toEqual(["3"]);
    // The details have all attributes of one object.
    press(/Lamp/);
    const details = within(screen.getByRole("group", { name: "Check the result" }));
    expect(details.getAllByRole("term").map(({ textContent }) => textContent)).toEqual([
      "Color",
      "Condition",
    ]);
    press("Coffee table 2 Select all");
    press("Right");
    expect(details.getByRole("status").textContent).toContain("2 of 3 checked");
  });

  it("shows and saves exactly the JSON that the person designed", async () => {
    const saved: { name: string; content: Blob }[] = [];
    let content = new Blob();
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: (blob: Blob) => {
          content = blob;
          return "blob:test";
        },
        revokeObjectURL() {},
      }),
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push({ name: this.download, content });
    });
    await open();
    press("Data");
    press("JSON");
    const text = screen.getByRole("region", { name: "Answer as JSON" }).textContent;
    // As text, because the order counts too.
    expect(text).toBe(JSON.stringify(data, null, 2));
    press("Save JSON");
    press("Save CSV");
    click.mockRestore();
    expect(saved.map(({ name }) => name)).toEqual([`vie-${ID}.json`, `vie-${ID}.csv`]);
    expect(saved[0]?.content.size).toBe(new Blob([text]).size);
  });

  it("works without any place, with the plain photo and no CSV", async () => {
    const list = ["milk", "bread", null];
    answers.analysis = () => Response.json(answer({ data: list }, []));
    await open();
    expect(title()).toBe("The answer is ready");
    expect(screen.getByRole("img")).toBeTruthy();
    expect(boxes()).toEqual([]);
    expect(listed()).toEqual(["milk", "bread", "Not visible"]);
    // Nothing to lift, and no objects to check.
    expect(screen.queryByRole("group", { name: "View" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Check the result" })).toBeNull();
    press("JSON");
    expect(screen.queryByRole("button", { name: "Save CSV" })).toBeNull();
  });

  it("says so when the whole answer is an empty list", async () => {
    answers.analysis = () => Response.json(answer({ data: [] }, []));
    await open();
    expect(words().textContent).toBe("None");
  });

  it("stays readable after the photo was deleted, without anything to choose", async () => {
    answers.image = () => problem(404, "not_found", "There is no photo with this ID.");
    await open();
    expect(screen.getByText(/^The photo was deleted/).textContent).toContain("still here");
    expect(listed()).toEqual(["1HoodSeverity: High", "2DoorSeverity: Low"]);
    expect(values()).toContain("Vehicle type: SUV");
    expect(screen.queryByRole("button", { name: /Hood/ })).toBeNull();
  });

  it("is still there after the photo was deleted, also without any place", async () => {
    answers.analysis = () => Response.json(answer({ data: { store: "Corner shop" } }, []));
    answers.image = () => problem(404, "not_found", "There is no photo with this ID.");
    await open();
    expect(screen.getByText(/^The photo was deleted/).textContent).toContain("still here");
    expect(values()).toEqual(["Store: Corner shop"]);
  });

  it("says which version of the template it used, also when it failed", async () => {
    await open();
    expect(screen.getByText("Vehicle damage, version 2")).toBeTruthy();
    cleanup();
    const [execution] = analysis().executions;
    answers.analysis = () =>
      Response.json(
        answer(
          {
            status: "failed",
            data: null,
            error: { code: "timeout", detail: "The AI took too long." },
            executions: execution ? [{ ...execution, task: "extract", status: "failed" }] : [],
          },
          [],
        ),
      );
    await open();
    expect(screen.getByText("Vehicle damage, version 2")).toBeTruthy();
  });
});

describe("checking the result", () => {
  const objects = [
    object("door", 0.1, { condition: "worn" }),
    object("door", 0.3, { condition: "good" }),
    object("sink", 0.5, { condition: "worn" }),
  ];
  const bar = () => screen.getByRole("group", { name: "Check the result" });
  const progress = () => within(bar()).getByRole("status").textContent;
  beforeEach(() => {
    answers.analysis = () => Response.json(analysis({}, objects));
  });

  it("goes from one object to the next, and remembers the answers", async () => {
    await open();
    expect(progress()).toBe("Is the AI right? 0 of 3 checked");
    press("Check the objects");
    expect(progress()).toBe("1 Door 0 of 3 checked");
    press("Right");
    expect(progress()).toBe("2 Door 1 of 3 checked");
    press("Wrong");
    expect(progress()).toBe("3 Sink 2 of 3 checked");
    expect(listed()[0]).toBe("1DoorCondition: WornRight");
    expect(listed()[1]).toBe("2DoorCondition: GoodWrong");

    cleanup();
    forgetChecks();
    await open();
    expect(progress()).toBe("Is the AI right? 2 of 3 checked");
    press("Continue");
    press("Right");
    expect(progress()).toBe("3 Sink 3 of 3 checked");
    // A second press takes it back.
    press("Right");
    expect(progress()).toBe("3 Sink 2 of 3 checked");
  });

  it("goes to the next object and back without an answer, and closes the details", async () => {
    await open();
    press("Check the objects");
    press("Next object");
    expect(progress()).toBe("2 Door 0 of 3 checked");
    press("Previous object");
    press("Previous object");
    expect(progress()).toBe("3 Sink 0 of 3 checked");
    press("Next object");
    expect(progress()).toBe("1 Door 0 of 3 checked");
    press("Close the details");
    expect(progress()).toBe("Is the AI right? 0 of 3 checked");
    expect(faded()).toEqual([]);
  });

  it("gives an object a better name, and keeps the answer of the AI", async () => {
    await open();
    press(/Sink/);
    press("Rename");
    const name = screen.getByLabelText("What is it really?");
    expect(name).toHaveProperty("value", "Sink");
    fireEvent.change(name, { target: { value: "Kitchen  cabinet" } });
    press("Save name");
    expect(listed()[2]).toBe("3Kitchen cabinetThe AI said SinkCondition: WornWrong");

    press("Data");
    press("JSON");
    expect(parse(screen.getByRole("region", { name: "Objects as JSON" }).textContent)).toEqual(
      objects,
    );
  });

  it("chooses a whole group with its title, on the photo and in the list", async () => {
    await open();
    press("Door 2 Select all");
    expect(faded()).toEqual(["3"]);
    expect(progress()).toBe("Door, all 2 0 of 3 checked");
    const chosen = screen.getAllByRole("button", { pressed: true }).map((one) => one.textContent);
    expect(chosen).toContain("1DoorCondition: Worn");
    expect(chosen).toContain("2DoorCondition: Good");

    press("Door 2 Select all");
    expect(faded()).toEqual([]);
    // One object alone is not a group.
    expect(screen.queryByRole("button", { name: /Sink.*Select all/ })).toBeNull();
  });

  it("answers for a whole group, but keeps an earlier answer about one object", async () => {
    await open();
    press(/^1\s*Door/);
    press("Wrong");
    press("Door 2 Select all");
    expect(progress()).toBe("Door, the 1 not checked yet 1 of 3 checked");
    press("Right");
    expect(listed().slice(0, 2)).toEqual([
      "1DoorCondition: WornWrong",
      "2DoorCondition: GoodRight",
    ]);
    expect(progress()).toBe("3 Sink 2 of 3 checked");
  });

  it("gives a whole group a better name, and takes it back", async () => {
    await open();
    const rename = (value: string) => {
      press("Rename");
      fireEvent.change(screen.getByLabelText("What are they really?"), { target: { value } });
      press("Save name");
    };
    press("Door 2 Select all");
    rename("Window");
    expect(listed()).toEqual([
      "1WindowThe AI said DoorCondition: WornWrong",
      "2WindowThe AI said DoorCondition: GoodWrong",
      "3SinkCondition: Worn",
    ]);
    expect(progress()).toBe("3 Sink 2 of 3 checked");

    press("Window 2 Select all");
    rename("Door");
    expect(listed()[0]).toBe("1DoorCondition: Worn");
    expect(progress()).toBe("Door, all 2 0 of 3 checked");
  });

  it("does not show them to the next person at this browser", async () => {
    await open();
    press("Check the objects");
    press("Right");
    expect(progress()).toContain("1 of 3 checked");
    cleanup();
    await open(AsUser);
    expect(progress()).toBe("Is the AI right? 0 of 3 checked");
    cleanup();
    await open();
    expect(progress()).toBe("Is the AI right? 1 of 3 checked");
  });

  it("keeps the ones from before VIE had a login, until they change", async () => {
    const checks = { [objects[0]?.id ?? ""]: { verdict: "right" } };
    localStorage.setItem(`vie-checks-${ID}`, JSON.stringify(checks));
    await open();
    expect(progress()).toBe("Is the AI right? 1 of 3 checked");
    press("Continue");
    press("Right");
    expect(localStorage.getItem(`vie-checks-${ID}`)).toBeNull();
    cleanup();
    forgetChecks();
    await open();
    expect(progress()).toBe("Is the AI right? 2 of 3 checked");
  });

  it("ignores saved text that is not from VIE", async () => {
    localStorage.setItem(`vie-checks-${ANNA.id}-${ID}`, '{"a":{"verdict":"maybe"},"b":3}');
    await open();
    expect(progress()).toBe("Is the AI right? 0 of 3 checked");
  });
});

describe("the view", () => {
  const view = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

  it("has the marks on the flat photo at the start, and stays the way a person chose", async () => {
    await open();
    expect(view("Objects")).toBe("true");
    expect(screen.queryByText(/not a real distance/)).toBeNull();
    press("3D");
    expect(screen.getByText(/not a real distance/)).toBeTruthy();

    cleanup();
    await open();
    expect(view("3D")).toBe("true");
  });

  it("can show the photo with nothing on it, but always what a person chooses", async () => {
    await open();
    press("Photo");
    expect(faded()).toEqual(["1"]);
    press(/Sink/);
    expect(faded()).toEqual([]);

    // The next result has its marks again.
    cleanup();
    await open();
    expect(view("Objects")).toBe("true");
  });

  it("still changes when the browser blocks the storage", async () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, clear() {} });
    await open();
    press("3D");
    expect(view("3D")).toBe("true");
  });
});

describe("a running analysis", () => {
  it("shows the photo and the time, then the result", async () => {
    answers.analysis = () =>
      Response.json(analysis({ status: "running", finished_at: null, executions: [] }, []));
    await open();
    expect(title()).toBe("Waiting for the AI");
    expect(screen.getByRole("img")).toBeTruthy();
    await wait(3_000);
    expect(screen.getByText("Time since you started: 3 s")).toBeTruthy();
    expect(listed()).toEqual(["Photo ready, done", "Answer from Local AI – Fast", "Result"]);
    expect(light()).toBe(true);

    answers.analysis = () => Response.json(analysis());
    await wait(ASK_AGAIN_AFTER_MS);
    expect(title()).toBe("1 object found");
    expect(screen.queryByText(/Time since you started/)).toBeNull();
    expect(light()).toBe(false);
  });

  it("shows the stage without a photo until the photo is ready", async () => {
    answers.analysis = () =>
      Response.json(analysis({ status: "queued", finished_at: null, executions: [] }, []));
    answers.image = () =>
      Response.json(image({ status: "processing", display_url: null, width: null, height: null }));
    await open();
    expect(title()).toBe("Preparing the photo");
    expect(screen.queryByRole("img")).toBeNull();
    expect(light()).toBe(false);
    expect(document.querySelector(".stage")).toBeTruthy();
    expect(document.querySelector("[aria-current=step]")?.textContent).toBe("Preparing the photo");
  });

  it("keeps what it shows while VIE does not answer, and goes on afterwards", async () => {
    answers.analysis = () =>
      Response.json(analysis({ status: "running", finished_at: null, executions: [] }, []));
    await open();
    answers.analysis = () => problem(503, "service_unavailable", "The service cannot answer now.");
    await wait(ASK_AGAIN_AFTER_MS);
    expect(title()).toBe("Waiting for the AI");
    expect(screen.getByRole("alert").textContent).toContain("The service cannot answer now.");

    answers.analysis = () => Response.json(analysis());
    await wait(ASK_AGAIN_AFTER_MS);
    expect(title()).toBe("1 object found");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a failed analysis", () => {
  const failed = (code: "provider_unavailable" | "image_rejected", detail: string) => () =>
    Response.json(analysis({ status: "failed", error: { code, detail } }, []));

  it("shows the reason, and tries again with the same photo and the same AI", async () => {
    answers.analysis = failed("provider_unavailable", "The local AI is not running.");
    await open();
    expect(title()).toBe("The analysis failed");
    expect(
      screen.getByText("The local AI is not running. Open AI models to see what to do."),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Try again with Local AI – Fast" }));
    fireEvent.click(screen.getByRole("button", { name: "Starting…" }));
    await wait(0);
    const sent = requests.filter(({ method }) => method === "POST");
    expect(sent).toEqual([
      {
        path: "/api/v1/analyses",
        method: "POST",
        body: { image_ids: [IMAGE_ID], ai_model_id: LOCAL.id, profile_id: PROFILE_ID },
      },
    ]);
    expect(push).toHaveBeenCalledWith(`/analyses/${IMAGE_ID}`);
  });

  it("sends a user to an admin, because the page AI models is not for them", async () => {
    answers.analysis = failed("provider_unavailable", "The local AI is not running.");
    await open(AsUser);
    expect(
      screen.getByText(
        "The local AI is not running. Ask an admin what to do, or choose another AI.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Open AI models/)).toBeNull();
  });

  it("says so when the template was deleted", async () => {
    answers.analysis = failed("provider_unavailable", "The local AI is not running.");
    answers.create = () =>
      problem(422, "invalid_request", "The request is not valid.", {
        errors: [{ path: "profile_id", message: "There is no such profile." }],
      });
    await open();
    press("Try again with Local AI – Fast");
    await wait(0);
    expect(screen.getByRole("alert").textContent).toContain("This template was deleted.");
    expect(push).not.toHaveBeenCalled();
  });

  it("does not offer to try again with a photo that cannot be used", async () => {
    answers.analysis = failed("image_rejected", "The photo is damaged.");
    answers.image = () =>
      Response.json(image({ status: "rejected", display_url: null, rejected_reason: "damaged" }));
    await open();
    expect(screen.getByText("The photo is damaged.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Analyze another photo" })).toBeTruthy();
  });
});

describe("trying again after another AI failed", () => {
  const error = { code: "rate_limited", detail: "Groq has reached its limit." } as const;
  const failed = (changes: Partial<Analysis>) => () =>
    Response.json(analysis({ status: "failed", error, executions: [], ...changes }, []));
  const BUILT_IN = ["Try again with Local AI – Fast", "Try again with Local AI – Careful"];
  const offers = () =>
    screen.queryAllByRole("button", { name: /^Try again/ }).map(({ textContent }) => textContent);

  it("offers the same AI and the ones that come with VIE, without an upload", async () => {
    answers.analysis = failed({ ai: "online", ai_name: "Groq" });
    await open();
    expect(offers()).toEqual(["Try again with Groq", ...BUILT_IN]);
    fireEvent.click(screen.getByRole("button", { name: "Try again with Local AI – Fast" }));
    await wait(0);
    expect(requests.at(-1)?.body).toMatchObject({ ai_model_id: LOCAL.id });
  });

  it("offers only the same AI when this VIE has no local AI", async () => {
    ais = [{ ...GROQ, is_active: true }];
    answers.analysis = failed({ ai: "online", ai_name: "Groq" });
    await open();
    expect(offers()).toEqual(["Try again with Groq"]);
  });

  it("takes the model that failed when the platform has two", async () => {
    const other = { ...GROQ, id: IMAGE_ID, model: "another-model", model_name: "Another model" };
    ais = [LOCAL, CAREFUL, GROQ, other];
    const execution = { ...analysis().executions[0], model: "another-model" };
    answers.analysis = failed({
      ai: "online",
      ai_name: "Groq",
      executions: [execution as Analysis["executions"][0]],
    });
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Try again with Groq" }));
    await wait(0);
    expect(requests.at(-1)?.body).toMatchObject({ ai_model_id: other.id });
  });

  it("offers each local AI once, first the one that failed", async () => {
    answers.analysis = failed({ ai: "local", ai_name: CAREFUL.platform_name });
    await open();
    expect(offers()).toEqual(BUILT_IN.toReversed());
  });

  // Results from before there were two say "Local AI".
  it.each(["Ollama", "Local AI"])(
    "never offers to send a photo of %s online, because it stayed on this computer",
    async (ai_name) => {
      ais = [{ ...LOCAL, is_active: false }, CAREFUL, { ...GROQ, is_active: true }];
      answers.analysis = failed({ ai: "local", ai_name });
      await open();
      expect(offers()).toEqual(BUILT_IN);
    },
  );
});

describe("the photo", () => {
  const deleteButton = () => screen.getAllByRole("button", { name: "Delete photo" });
  const confirm = async () => {
    const [ask] = deleteButton();
    if (ask) fireEvent.click(ask);
    const really = deleteButton().at(-1);
    if (really) fireEvent.click(really);
    await wait(0);
  };

  it("is deleted only after a clear question, and the result stays", async () => {
    await open();
    const [ask] = deleteButton();
    if (ask) fireEvent.click(ask);
    expect(screen.getByRole("dialog", { name: "Delete this photo?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep photo" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(requests.some(({ method }) => method === "DELETE")).toBe(false);

    await confirm();
    expect(requests.at(-1)).toMatchObject({
      method: "DELETE",
      path: `/api/v1/images/${IMAGE_ID}`,
    });
    expect(document.activeElement?.textContent).toMatch(/^The photo was deleted/);
    expect(screen.queryByRole("img")).toBeNull();
    expect(listed()).toEqual(["1Sink"]);
    // Nothing is left to show on the photo or to delete.
    expect(screen.queryByRole("button", { name: /Sink|Delete/ })).toBeNull();
  });

  it("stays when it could not be deleted, and the question says why", async () => {
    answers.delete = () => problem(503, "service_unavailable", "Photos are not available now.");
    await open();
    await confirm();
    expect(screen.getByRole("alert").textContent).toBe("Photos are not available now.");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("img")).toBeTruthy();
  });

  it("counts as deleted when another tab deleted it first", async () => {
    answers.delete = () => problem(404, "not_found", "There is no photo with this ID.");
    await open();
    await confirm();
    expect(screen.getByText(/^The photo was deleted/)).toBeTruthy();
  });

  it("may be gone already, and the result is still readable", async () => {
    answers.image = () => problem(404, "not_found", "There is no photo with this ID.");
    await open();
    expect(title()).toBe("1 object found");
    expect(screen.getByText(/^The photo was deleted/)).toBeTruthy();
    expect(listed()).toEqual(["1Sink"]);
    const before = requests.length;
    await wait(ASK_AGAIN_AFTER_MS * 5);
    expect(requests).toHaveLength(before);
  });

  it("says so when its file cannot be loaded", async () => {
    await open();
    fireEvent.error(screen.getByRole("img"));
    expect(screen.getByText(/^The photo cannot be shown now/)).toBeTruthy();
    expect(boxes()).toEqual([]);
  });
});

it("sends people to the status page, not to support, when something in VIE broke", async () => {
  answers.analysis = () => problem(500, "internal_error", "Contact support.");
  await open();
  expect(title()).toBe("Cannot load the result");
  expect(screen.getByText(/Open Status to see what to do/)).toBeTruthy();
});

it("says when the analysis does not exist, and stops asking", async () => {
  answers.analysis = () => problem(404, "not_found", "There is no such analysis.");
  await open();
  expect(title()).toBe("Analysis not found");
  await wait(ASK_AGAIN_AFTER_MS * 5);
  expect(requests).toHaveLength(1);
});
