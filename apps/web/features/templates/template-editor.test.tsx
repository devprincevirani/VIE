import type { RecognitionProfileDetail } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChangeTemplate } from "./change-template";
import { BUILT_IN, CAR, CAR_TASK, savedTemplates } from "./fake-templates";
import { READ_AFTER_MS } from "./field-preview";
import { NewTemplate } from "./new-template";

// The page has many buttons, and jsdom needs long to find one by its name when the computer is busy.
vi.setConfig({ testTimeout: 20_000 });

const push = vi.fn();
let search = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(search),
}));

const LIST = "/api/v1/recognition-profiles";
const ONE = `${LIST}/${CAR.id}`;
const PROMPT = "What should the AI do?";
const JSON_TEXT = "Example in JSON";

let detail: RecognitionProfileDetail;
/** What each address answers, such as "POST /api/v1/recognition-profiles". */
let answers: Record<string, () => Response>;
let requests: { address: string; body: unknown }[];

beforeEach(() => {
  vi.useFakeTimers();
  search = "";
  push.mockReset();
  requests = [];
  detail = {
    ...CAR,
    versions: [
      { number: 2, created_at: "2026-12-28T10:00:00.000Z", is_active: true, task: CAR_TASK },
      {
        number: 1,
        created_at: "2026-12-27T10:00:00.000Z",
        is_active: false,
        task: { ...CAR_TASK, instructions: "The first question." },
      },
    ],
  };
  answers = {
    [`GET ${LIST}`]: () => Response.json(savedTemplates(CAR)),
    [`POST ${LIST}`]: () => Response.json(CAR, { status: 201 }),
    [`GET ${ONE}`]: () => Response.json(detail),
    [`PATCH ${ONE}`]: () => Response.json({ ...CAR, version: 3 }),
    [`POST ${ONE}/rollback`]: () =>
      Response.json({
        ...CAR,
        version: 1,
        task: { ...CAR_TASK, instructions: "The first question." },
      }),
  };
  Element.prototype.scrollIntoView = () => undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("fetch", (path: string, { method = "GET", body }: RequestInit) => {
    const address = `${method} ${path}`;
    requests.push({ address, body: typeof body === "string" ? JSON.parse(body) : undefined });
    const answer = answers[address]?.();
    return answer ? Promise.resolve(answer) : Promise.reject(new TypeError("Nothing answers"));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a new template", () => {
  it("sends what the person wrote, and opens the photo page", async () => {
    await openNew();
    type("Name", " Car damage ");
    type("Description (optional)", "Finds damage on a car.");
    type(PROMPT, "List the damage of this car.");
    await press("JSON");
    type(
      JSON_TEXT,
      `{"can_drive": true, "damages": [
        {"part": "the damaged part", "severity": "low | medium | high", "place": "box"}
      ]}`,
    );
    await press("Save and try on a photo");
    expect(requests).toEqual([
      {
        address: `POST ${LIST}`,
        body: { name: "Car damage", description: "Finds damage on a car.", task: CAR_TASK },
      },
    ]);
    expect(push).toHaveBeenCalledWith(`/?template=${CAR.id}`);
    // The next page is on its way. A second press must not save it twice.
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(requests).toHaveLength(1);
  });

  it("goes to the list with only Save", async () => {
    await openNew();
    type("Name", "Car damage");
    type(PROMPT, "Look at the car.");
    await press("Save");
    expect(push).toHaveBeenCalledWith("/templates");
  });

  it("says what is missing, and sends nothing", async () => {
    await openNew();
    await press("Save");
    expectError("Name", "Give the template a name.");
    expectError(PROMPT, "Write what the AI should do.");
    expect(document.activeElement).toBe(field("Name"));
    type("Name", "Cars");
    expect(field("Name").getAttribute("aria-invalid")).toBe("false");
    expect(requests).toEqual([]);
  });

  it("shows an error of Core at its field, and another one above the buttons", async () => {
    answers[`POST ${LIST}`] = () => problem([{ path: "name", message: "This name is used." }]);
    await openNew();
    type("Name", "Car damage");
    type(PROMPT, "Look at the car.");
    await press("Save");
    expectError("Name", "This name is used.");
    expect(document.activeElement).toBe(field("Name"));

    answers[`POST ${LIST}`] = () => problem([]);
    await press("Save");
    expect(screen.getByRole("alert").textContent).toBe("The request is not valid.");
    expect(push).not.toHaveBeenCalled();
  });

  it("warns before text gets lost with the tab", async () => {
    await openNew();
    expect(leave()).toBe(false);
    type(PROMPT, "Look at the car.");
    expect(leave()).toBe(true);
  });
});

describe("the fields of the answer", () => {
  it("make a template without JSON, and show what comes back", async () => {
    await openNew();
    type("Name", "Car damage");
    type(PROMPT, "List the damage of this car.");
    type("Name: field 1", "can_drive");
    type("Kind: can_drive", "yes_no");
    type("What belongs here (optional): can_drive", "");
    type("Name: field 2", "damages");
    type("Name: field 1 in damages", "part");
    type("What belongs here (optional): part in damages", "the damaged part");
    type("Name: field 2 in damages", "severity");
    type("Choices: severity in damages", "low, medium,high");
    const example = screen.getByRole("region", { name: "What you get back" }).textContent;
    expect(example).toContain(`"severity": "low | medium | high"`);
    await press("Save");
    expect(requests[0]?.body).toMatchObject({ task: CAR_TASK });
  });

  it("can be added, moved and removed with the keyboard in the right place", async () => {
    await openNew();
    await press("Add field to objects");
    expect(document.activeElement).toBe(field("Name: field 4 in objects"));
    type("Name: field 4 in objects", "color");
    await press("Move up: color in objects");
    expect(names()).toEqual(["summary", "objects", "name", "condition", "color", "place"]);
    expect(document.activeElement).toBe(button("Move up: color in objects"));
    await press("Move up: objects");
    expect(document.activeElement).toBe(button("Move up: objects"));
    expect(button("Move up: objects").getAttribute("aria-disabled")).toBe("true");

    await press("Remove: objects");
    expect(document.activeElement).toBe(field("Name: field 1"));
    await press("Remove: summary");
    expect(document.activeElement).toBe(button("Add field"));
    await press("Save");
    expect(screen.getByText("The answer has a part without fields.")).toBeTruthy();
  });

  it("show each message until its field is good", async () => {
    await openNew();
    type("Name", "Cars");
    type(PROMPT, "Look at the car.");
    await press("Add field");
    type("Kind: summary", "choice");
    await press("Save");
    expect(requests).toEqual([]);
    expect(document.activeElement).toBe(field("Choices: summary"));
    expectError("Name: field 3", "A field needs a name.");
    type("Choices: summary", "good, bad");
    expect(field("Choices: summary").getAttribute("aria-invalid")).toBe("false");
    expectError("Name: field 3", "A field needs a name.");
    type("Name: field 3", "summary");
    expect(screen.getByText("Two fields have the same name.")).toBeTruthy();
    type("Name: field 3", "color");
    await press("Save");
    expect(requests).toHaveLength(1);
  });

  it("can be a list, with simple items or with fields", async () => {
    await openNew();
    type("Name", "Cars");
    type(PROMPT, "Look at the car.");
    await press("A list");
    expect(names()[0]).toBe("summary");
    type("Each item is: the answer", "text");
    expect(names()).toEqual([]);
    type("What belongs here (optional): the answer", "a color");
    await press("Save");
    expect(requests[0]?.body).toMatchObject({
      task: { answer: { kind: "list", item: { kind: "text", hint: "a color" } } },
    });
  });

  it("wait until a mistake in the JSON is gone", async () => {
    await openNew();
    await press("JSON");
    type(JSON_TEXT, `{"color": "text"`);
    await press("Fields");
    expect(screen.getByText(/^Correct the JSON first.*closing }/)).toBeTruthy();
    expect(field(JSON_TEXT).value).toBe(`{"color": "text"`);
    type(JSON_TEXT, `{"color": "text"}`);
    expect(screen.queryByText(/^Correct the JSON first/)).toBeNull();
    await press("Fields");
    expect(names()).toEqual(["color"]);
  });
});

describe("what VIE understood", () => {
  it("follows the example in plain words", async () => {
    await openNew();
    await press("JSON");
    type(
      JSON_TEXT,
      `{"total": 3, "safe": true, "tags": ["text"], "damages": [{"part": "the damaged part", "severity": "how bad: low | high", "place": "box"}]}`,
    );
    await wait(READ_AFTER_MS);
    const preview = screen.getByRole("region", { name: "VIE understood" });
    const [total, safe, tags, damages, ...inside] = within(preview)
      .getAllByRole("listitem")
      .map(({ textContent }) => textContent);
    expect([total, safe, tags]).toEqual([
      "total a number",
      "safe yes or no",
      "tags a list. Each item is text",
    ]);
    expect(damages).toMatch(/^damages a list\. Each item has:/);
    expect(inside).toEqual([
      "part textthe damaged part",
      "severity one of: low, highhow bad",
      "place a place on the photo",
    ]);
  });

  it("says what is wrong with the JSON, and shows no old fields", async () => {
    await openNew();
    await press("JSON");
    type(JSON_TEXT, `{"color": "text"}`);
    await wait(READ_AFTER_MS);
    type(JSON_TEXT, `{"color": "text"`);
    await wait(READ_AFTER_MS);
    const preview = screen.getByRole("region", { name: "VIE does not understand this yet" });
    const shown = within(preview).getByRole("status").textContent;
    expect(shown).toMatch(/closing }/);
    expect(within(preview).queryByText("color")).toBeNull();

    type("Name", "Cars");
    type(PROMPT, "Look at the car.");
    await press("Save");
    expectError(JSON_TEXT, shown);
    expect(document.activeElement).toBe(field(JSON_TEXT));
    expect(requests).toEqual([]);
  });
});

describe("how the result will look", () => {
  const LOOK = "How the result will look";
  const preview = () => screen.getByRole("region", { name: LOOK });
  /** The names of the things in it, each once. */
  const things = () => [
    ...new Set(
      within(preview())
        .getAllByRole("listitem")
        .flatMap(({ textContent }) => /\d(\D+ \d)/.exec(textContent)?.[1] ?? []),
    ),
  ];

  it("follows the answer, a moment after the last key", async () => {
    await openNew();
    expect(things()).toContain("Name 1");
    await press("JSON");
    type(
      JSON_TEXT,
      `{"damages": [{"part": "text", "severity": "low | high", "place": "box"}], "safe": true}`,
    );
    await wait(READ_AFTER_MS - 1);
    expect(things()).toContain("Name 1");
    await wait(1);
    expect(things()).toEqual(["Part 1", "Part 2", "Part 3", "Part 4", "Part 5"]);
    expect(within(preview()).getByRole("button", { name: "Low 4" })).toBeTruthy();
    expect(within(preview()).getByRole("heading", { name: "About the photo" })).toBeTruthy();
    const fields = within(preview()).getByRole("region", { name: "Where each field goes" });
    expect(fields.textContent).toContain("partThe name of each thing");
    expect(fields.textContent).toContain("severityThe bar with buttons");
  });

  it("keeps the last good answer while there is a mistake", async () => {
    await openNew();
    await press("JSON");
    type(JSON_TEXT, `{"color": "text"`);
    await wait(READ_AFTER_MS);
    expect(things()).toContain("Name 1");
    expect(within(preview()).getByText(/last version without a mistake/)).toBeTruthy();
    type(JSON_TEXT, `{"color": "text"}`);
    await wait(READ_AFTER_MS);
    expect(within(preview()).queryByText(/last version without a mistake/)).toBeNull();
    // Nothing has a place, so the page shows the fields in words.
    expect(within(preview()).queryByRole("img")).toBeNull();
    expect(within(preview()).getByText("Color")).toBeTruthy();
  });

  it("says what is missing, in the words of the view that is open", async () => {
    await openNew();
    await press("JSON");
    type(JSON_TEXT, `{"damages": [{"part": "text"}]}`);
    await wait(READ_AFTER_MS);
    const tips = () => within(preview()).getByRole("region", { name: "To show more" }).textContent;
    expect(tips()).toContain(`"place": "box"`);
    await press("Fields");
    expect(tips()).toContain("place, a place on the photo");
  });

  it("can be used without saving the template", async () => {
    await openNew();
    type("Name", "Cars");
    type(PROMPT, "Look at the car.");
    fireEvent.click(within(preview()).getByRole("button", { name: "Worn 2" }));
    expect(things()).toEqual(["Name 1", "Name 5"]);
    fireEvent.click(within(preview()).getByRole("button", { name: /^6 ?Name 5/ }));
    expect(within(preview()).getByRole("heading", { name: /^6 ?Name 5$/ })).toBeTruthy();
    fireEvent.click(within(preview()).getByRole("button", { name: "3D" }));
    const lift = within(preview()).getByRole("slider", { name: "Lift" });
    expect(fireEvent.keyDown(lift, { key: "Enter" })).toBe(false);
    await wait(READ_AFTER_MS);
    expect(requests).toEqual([]);
  });
});

describe("a copy", () => {
  it("of the built-in one becomes a question that a person can change", async () => {
    search = `copy=${BUILT_IN.id}`;
    await openNew();
    expect(field("Name").value).toBe("Home copy");
    expect(field(PROMPT).value).toContain("- window: A window with its frame.");
    await press("JSON");
    expect(field(JSON_TEXT).value).toContain(`"label": "window | ceiling_light"`);
    await press("Save");
    expect(requests.at(-1)).toMatchObject({
      address: `POST ${LIST}`,
      body: { name: "Home copy", task: { type: "extract" } },
    });
  });

  it("starts with an empty one when the other is gone", async () => {
    search = "copy=0199a000-0000-7000-8000-0000000000ff";
    await openNew();
    expect(screen.getByText(/does not exist anymore/)).toBeTruthy();
    expect(field("Name").value).toBe("");
  });
});

describe("a saved template", () => {
  it("sends only what changed", async () => {
    await openSaved();
    expect(field("Name").value).toBe("Car damage");
    type("Name", "Cars");
    await press("Save");
    expect(requests).toContainEqual({ address: `PATCH ${ONE}`, body: { name: "Cars" } });
    expect(screen.getByText("Saved.")).toBeTruthy();

    type(PROMPT, "Look again.");
    await press("Save");
    expect(requests).toContainEqual({
      address: `PATCH ${ONE}`,
      body: { task: { ...CAR_TASK, instructions: "Look again." } },
    });
    expect(screen.getByText("Saved. New photos use version 3.")).toBeTruthy();
    // The new version comes from Core.
    expect(requests.at(-1)?.address).toBe(`GET ${ONE}`);
    expect(push).not.toHaveBeenCalled();
  });

  it("does not save a text without changes, but still opens the photo page", async () => {
    await openSaved();
    await press("JSON");
    await press("Save");
    expect(screen.getByText(/^Nothing changed/)).toBeTruthy();
    await press("Save and try on a photo");
    expect(push).toHaveBeenCalledWith(`/?template=${CAR.id}`);
    expect(requests).toHaveLength(1);
  });

  it("goes back to an older version", async () => {
    await openSaved();
    expect(versions()).toEqual(["Version 2 In use", "Version 1 "]);
    expect(screen.queryByText(/not saved/)).toBeNull();
    type(PROMPT, "Something new.");
    expect(screen.getByText(/not saved. Another version replaces them/)).toBeTruthy();

    await press("Use this version: 1");
    expect(requests.at(-1)).toEqual({ address: `POST ${ONE}/rollback`, body: { version: 1 } });
    expect(versions()).toEqual(["Version 2 ", "Version 1 In use"]);
    expect(field(PROMPT).value).toBe("The first question.");
    expect(screen.queryByText(/not saved/)).toBeNull();
    const message = screen.getByText(/^New photos use version 1 again/);
    expect(message.parentElement).toBe(document.activeElement);
  });

  it("offers a copy of the built-in one, because it cannot change", async () => {
    detail = { ...detail, ...BUILT_IN, id: CAR.id };
    await openSaved();
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.getByRole("link", { name: "Make a copy" }).getAttribute("href")).toBe(
      `/templates/new?copy=${CAR.id}`,
    );
  });

  it("says when it does not exist", async () => {
    answers[`GET ${ONE}`] = () => problem([], "not_found", 404);
    await openSaved();
    expect(screen.getByText(/^This template does not exist/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "All templates" })).toBeTruthy();
  });
});

const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

async function openNew() {
  render(<NewTemplate />);
  await wait(0);
}

async function openSaved() {
  render(<ChangeTemplate id={CAR.id} />);
  await wait(0);
}

const button = (name: string) => screen.getByRole("button", { name });

async function press(name: string) {
  fireEvent.click(button(name));
  await wait(0);
}

function field(label: string) {
  return screen.getByLabelText<HTMLInputElement>(label);
}

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/** The names of the fields, from top to bottom. */
const names = () =>
  screen.queryAllByLabelText<HTMLInputElement>(/^Name: /).map(({ value }) => value);

function versions() {
  return screen
    .getAllByRole("heading", { level: 3, name: /^Version / })
    .map(({ textContent }) => textContent);
}

/** True when the browser would ask before it closes the tab. */
const leave = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

function expectError(label: string, message: string) {
  const control = field(label);
  expect(control.getAttribute("aria-invalid")).toBe("true");
  const [error = ""] = (control.getAttribute("aria-describedby") ?? "").split(" ");
  expect(document.getElementById(error)?.textContent).toBe(message);
}

function problem(
  errors: { path: string; message: string }[],
  code = "invalid_request",
  status = 400,
): Response {
  return Response.json(
    {
      type: "about:blank",
      title: "Problem",
      status,
      code,
      detail: "The request is not valid.",
      request_id: "test",
      errors,
    },
    { status },
  );
}
