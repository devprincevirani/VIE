import { type AiModel } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiModelsPage } from "./ai-models-page";
import { CAREFUL, GROQ, LOCAL, notReady, savedAis } from "./fake-ai-models";
import { REPEAT_AFTER_MS } from "./use-ai-models";

const KEY = "gsk_secret";
const LOADING = /^The first photo takes about 10 to 15 seconds longer/;

let ais: AiModel[];
/** What each address answers, such as "POST /api/v1/ai-models". */
let answers: Record<string, () => Response | Promise<Response>>;
let requests: { address: string; body: unknown }[];

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  ais = [LOCAL];
  requests = [];
  answers = {
    "GET /api/v1/ai-models": () => Response.json(savedAis(...ais)),
    "POST /api/v1/ai-models/available": () =>
      Response.json({ models: ["llama-guard", "llama-scout", GROQ.model] }),
    "POST /api/v1/ai-models": () => {
      ais = [...ais, GROQ];
      return Response.json(GROQ, { status: 201 });
    },
    "PUT /api/v1/ai-models/active": () => {
      ais = ais.map((ai) => ({ ...ai, is_active: ai.id === GROQ.id }));
      return Response.json({ ...GROQ, is_active: true });
    },
  };
  vi.stubGlobal("fetch", async (path: string, { method = "GET", body }: RequestInit) => {
    const address = `${method} ${path}`;
    requests.push({ address, body: typeof body === "string" ? JSON.parse(body) : undefined });
    return (await answers[address]?.()) ?? Promise.reject(new Error(`Nothing answers ${address}`));
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the saved AIs", () => {
  it("says where a photo goes, and which one is in use", async () => {
    ais = [LOCAL, GROQ];
    await open();
    expect(row("Local AI – Fast").textContent).toContain("The photo is not sent to anyone.");
    expect(row("Groq").textContent).toContain("Sends the photo to Groq.");
    // The ones that come with VIE stay as they are.
    expect(within(row("Local AI – Fast")).getByText("In use")).toBeTruthy();
    expect(within(row("Local AI – Fast")).queryByRole("button")).toBeNull();
    expect(buttonsOf("Groq")).toEqual(["Use this", "Change", "Delete AI"]);
  });

  it("draws where a photo goes only for the eyes, because the words already say it", async () => {
    ais = [LOCAL, GROQ];
    await open();
    for (const [name, place] of [
      ["Local AI – Fast", "This computer"],
      ["Groq", "Groq"],
    ] as const) {
      const drawing = within(row(name)).getByText("Your photo").closest("[aria-hidden=true]");
      expect(drawing?.textContent).toBe(`Your photo${place}`);
    }
  });

  it("shows both local AIs with what to know about them, and uses the other one", async () => {
    ais = [LOCAL, CAREFUL];
    answers["PUT /api/v1/ai-models/active"] = () => {
      ais = [
        { ...LOCAL, is_active: false },
        { ...CAREFUL, is_active: true },
      ];
      return Response.json(ais[1]);
    };
    await open();
    expect(row("Local AI – Fast").textContent).toContain("Quicker.");
    expect(row("Local AI – Careful").textContent).toContain("Fewer mistakes about damage.");
    expect(buttonsOf("Local AI – Careful")).toEqual(["Use this"]);
    // It is not in use, so nobody waits for it.
    expect(screen.queryByText(LOADING)).toBeNull();

    await press("Use this");
    expect(names()).toEqual(["Local AI – Careful", "Local AI – Fast"]);
    expect(within(row("Local AI – Careful")).getByText(LOADING)).toBeTruthy();
  });

  it("says nothing about loading while the AI cannot be used", async () => {
    ais = [{ ...notReady(LOCAL, "not_running"), needs_loading: true }];
    await open();
    expect(row("Local AI – Fast").textContent).toContain("The local AI is not running.");
    expect(screen.queryByText(LOADING)).toBeNull();
  });

  it("does not offer to delete the one in use", async () => {
    ais = [
      { ...LOCAL, is_active: false },
      { ...GROQ, is_active: true },
    ];
    await open();
    expect(names()).toEqual(["Groq", "Local AI – Fast"]);
    expect(buttonsOf("Local AI – Fast")).toEqual(["Use this"]);
    expect(buttonsOf("Groq")).toEqual(["Change"]);
    expect(row("Groq").textContent).toContain("To delete it, use another AI first.");
  });

  it("uses another one", async () => {
    ais = [LOCAL, GROQ];
    await open();
    expect(names()).toEqual(["Local AI – Fast", "Groq"]);
    await press("Use this");
    expect(requests).toContainEqual({
      address: "PUT /api/v1/ai-models/active",
      body: { id: GROQ.id },
    });
    expect(screen.getAllByText("In use")).toHaveLength(1);
    expect(within(row("Groq")).getByText("In use")).toBeTruthy();
    expect(screen.getByText(/^VIE now uses Groq, qwen/)).toBeTruthy();
    // The button is gone and the card moved to the first place, so the keyboard goes on there.
    expect(names()).toEqual(["Groq", "Local AI – Fast"]);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: /^Groq/ }));
  });

  it("says why another one cannot be used now", async () => {
    ais = [LOCAL, GROQ];
    answers["PUT /api/v1/ai-models/active"] = () => problem(503, "Try again in a minute.");
    await open();
    await press("Use this");
    expect(within(row("Groq")).getByRole("alert").textContent).toBe("Try again in a minute.");
    expect(within(row("Local AI – Fast")).getByText("In use")).toBeTruthy();
  });

  it("explains a problem, and notices when it is gone", async () => {
    ais = [notReady(LOCAL, "starting"), notReady({ ...GROQ, has_key: false }, "no_key")];
    await open();
    expect(row("Local AI – Fast").textContent).toContain("The local AI is starting.");
    expect(row("Groq").textContent).toContain('Groq has no key. Press "Change" to add one.');

    ais = [LOCAL, ...ais.slice(1)];
    await wait(REPEAT_AFTER_MS);
    expect(screen.queryByText("The local AI is starting.")).toBeNull();
    // Only the person can add a key, so there is nothing left to ask.
    const asked = requests.length;
    await wait(REPEAT_AFTER_MS * 5);
    expect(requests).toHaveLength(asked);
  });

  it("keeps trying when VIE does not answer", async () => {
    const works = answers["GET /api/v1/ai-models"];
    answers["GET /api/v1/ai-models"] = () => problem(503, "The service cannot answer now.");
    await open();
    expect(screen.getByRole("alert").textContent).toBe(
      "The service cannot answer now. Trying again.",
    );
    if (works) answers["GET /api/v1/ai-models"] = works;
    await wait(REPEAT_AFTER_MS);
    expect(row("Local AI – Fast")).toBeTruthy();
    expect(screen.queryByText(/Trying again/)).toBeNull();
  });

  it("deletes one only after a clear question", async () => {
    ais = [LOCAL, GROQ];
    answers[`DELETE /api/v1/ai-models/${GROQ.id}`] = () => {
      ais = [LOCAL];
      return new Response(null, { status: 204 });
    };
    await open();
    await press("Delete AI");
    const question = screen.getByRole("dialog", { name: "Delete this AI?" });
    expect(question.textContent).toContain("VIE deletes Groq, qwen/qwen3.8-27b and its key.");
    expect(requests).toHaveLength(1);

    fireEvent.click(within(question).getByRole("button", { name: "Delete AI" }));
    await wait(0);
    expect(screen.queryByRole("heading", { name: /^Groq/ })).toBeNull();
    expect(document.activeElement?.textContent).toBe("Groq, qwen/qwen3.8-27b was deleted.");
  });
});

describe("adding an AI", () => {
  it("finds the models, saves, and makes using it the next step", async () => {
    await openForm("groq");
    expect(screen.getByText(/With a free key, use only test photos/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Get a key from Groq/ }).getAttribute("href")).toBe(
      "https://console.groq.com/keys",
    );

    type("Key", ` ${KEY} `);
    await press("Find models");
    expect(requests.at(-1)).toEqual({
      address: "POST /api/v1/ai-models/available",
      body: { platform: "groq", key: KEY },
    });
    // The model that works with VIE is first, and chosen.
    expect(models()).toEqual([`${GROQ.model}Suggested`, "llama-guard", "llama-scout"]);
    expect(field("Model").value).toBe(GROQ.model);

    fireEvent.click(screen.getByRole("radio", { name: "llama-scout" }));
    expect(models()).toHaveLength(3);
    await press("Save AI");
    expect(requests.find(({ address }) => address === "POST /api/v1/ai-models")?.body).toEqual({
      platform: "groq",
      key: KEY,
      model: "llama-scout",
    });
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.getByText(/is saved\. Press "Use this"/)).toBeTruthy();
    expect(row("Groq").contains(document.activeElement)).toBe(true);
    // One main action at a time: first "Use this", and "Add AI" again after it.
    expect(isMainAction(/^Use this/)).toBe(true);
    expect(isMainAction("Add AI")).toBe(false);
    await press("Use this");
    expect(isMainAction("Add AI")).toBe(true);
    expect(document.body.innerHTML).not.toContain(KEY);
    expect(window.location.href).not.toContain(KEY);
    expect(localStorage).toHaveLength(0);
  });

  it("hides the key, and forgets it when the platform changes", async () => {
    await openForm("groq");
    const key = field("Key");
    expect([key.type, key.autocomplete, key.name]).toEqual(["password", "off", ""]);
    expect(key.getAttribute("spellcheck")).toBe("false");
    type("Key", KEY);
    choosePlatform("other");
    expect(field("Key").value).toBe("");
  });

  it("asks only for what the platform needs", async () => {
    await openForm("ollama");
    expect(screen.queryByLabelText("Key")).toBeNull();
    expect(screen.queryByLabelText("Address")).toBeNull();
    expect(screen.queryByText(/test photos/)).toBeNull();
    await press("Find models");
    expect(requests.at(-1)?.body).toEqual({ platform: "ollama" });

    choosePlatform("other");
    type("Key", KEY);
    await press("Find models");
    expectError("Address", "Write the address.");
    expect(document.activeElement).toBe(field("Address"));
    type("Address", "https://ai.example.com/v1");
    fireEvent.keyDown(field("Address"), { key: "Enter" });
    await wait(0);
    expect(requests.at(-1)?.body).toEqual({
      platform: "other",
      key: KEY,
      address: "https://ai.example.com/v1",
    });
  });

  it("makes a long list shorter while the person types, and accepts another name", async () => {
    await openForm("groq");
    type("Key", KEY);
    await press("Find models");
    type("Model", "LLAMA");
    expect(models()).toEqual(["llama-guard", "llama-scout"]);
    type("Model", "brand-new");
    expect(models()).toEqual([]);
    expect(screen.getByText(/^No model in the list has this name/)).toBeTruthy();
    await press("Save AI");
    expect(requests).toContainEqual({
      address: "POST /api/v1/ai-models",
      body: { platform: "groq", key: KEY, model: "brand-new" },
    });
  });

  it("says what is missing before it asks VIE", async () => {
    await openForm("groq");
    const before = requests.length;
    await press("Save AI");
    expectError("Key", "Paste the key.");
    expectError("Model", "Choose a model.");
    expect(document.activeElement).toBe(field("Key"));
    expect(requests).toHaveLength(before);

    type("Key", "two words");
    await press("Find models");
    expectError("Key", "A key has no spaces or special letters.");
  });

  it("shows an error of VIE at its field, and keeps what the person typed", async () => {
    answers["POST /api/v1/ai-models/available"] = () =>
      problem(400, "Some fields are not valid.", [
        { path: "key", message: "Groq does not accept this key." },
      ]);
    await openForm("groq");
    type("Key", KEY);
    await press("Find models");
    expectError("Key", "Groq does not accept this key.");
    expect(field("Key").value).toBe(KEY);

    type("Key", `${KEY}2`);
    expect(field("Key").getAttribute("aria-invalid")).toBe("false");
    answers["POST /api/v1/ai-models"] = () => problem(503, "Groq did not answer. Try again.");
    type("Model", "llama-scout");
    await press("Save AI");
    expect(
      screen.getByText("Groq did not answer. Try again.").closest("[role=alert]"),
    ).toBeTruthy();
    expect(field("Model").value).toBe("llama-scout");
  });

  it("says what it is doing, and does it only once", async () => {
    let finish: (answer: Response) => void = () => undefined;
    answers["POST /api/v1/ai-models/available"] = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    await openForm("groq");
    type("Key", KEY);
    await press("Find models");
    expect(screen.getByText("Asking Groq for its models…").closest("[role=status]")).toBeTruthy();
    const asked = requests.length;
    await press("Find models");
    await press("Save AI");
    expect(requests).toHaveLength(asked);

    // The answer comes too late: the person already chose another platform.
    type("Model", "guard");
    choosePlatform("ollama");
    finish(Response.json({ models: ["llama-scout"] }));
    await wait(0);
    expect(models()).toEqual([]);
    expect(field("Model").value).toBe("");

    // What was typed for the first platform hides nothing here.
    await press("Find models");
    finish(Response.json({ models: ["llama-scout"] }));
    await wait(0);
    expect(models()).toEqual(["llama-scout"]);
  });

  it("starts from a page without any AI, and uses the first one at once", async () => {
    ais = [];
    answers["POST /api/v1/ai-models"] = () => {
      ais = [{ ...GROQ, is_active: true }];
      return Response.json(ais[0], { status: 201 });
    };
    await open();
    expect(
      screen.getByText("VIE has no AI yet. Add the first one, and VIE uses it for new photos."),
    ).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    expect(isMainAction("Add AI")).toBe(true);
    await press("Add AI");
    await press("Cancel");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add AI" }));

    await press("Add AI");
    expect(screen.queryByText(/^VIE has no AI yet/)).toBeNull();
    choosePlatform("groq");
    type("Key", KEY);
    type("Model", GROQ.model);
    await press("Save AI");
    expect(screen.getByText(/is saved\. VIE uses it for new photos\.$/)).toBeTruthy();
    expect(within(row("Groq")).getByText("In use")).toBeTruthy();
    expect(buttonsOf("Groq")).toEqual(["Change"]);
    expect(isMainAction("Add AI")).toBe(true);
  });

  it("closes without saving", async () => {
    await openForm("groq");
    await press("Cancel");
    expect(screen.queryByRole("form")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add AI" }));
  });
});

describe("changing an AI", () => {
  const PATCH = `PATCH /api/v1/ai-models/${GROQ.id}`;
  beforeEach(() => {
    ais = [LOCAL, GROQ];
    answers[`GET /api/v1/ai-models/${GROQ.id}/available`] = () =>
      Response.json({ models: ["llama-scout", GROQ.model] });
    answers[PATCH] = () =>
      Response.json({ ...GROQ, model: "llama-scout", model_name: "llama-scout" });
  });

  it("keeps the saved key when the field is empty", async () => {
    await open();
    await press("Change");
    expect(field("New key").value).toBe("");
    expect(screen.getByText("The saved key stays when this is empty.")).toBeTruthy();
    expect(screen.queryByLabelText("Platform")).toBeNull();

    await press("Find models");
    // The model that is saved stays chosen.
    expect(
      screen.getByRole<HTMLInputElement>("radio", { checked: true }).labels?.[0]?.textContent,
    ).toContain(GROQ.model);
    fireEvent.click(screen.getByRole("radio", { name: "llama-scout" }));
    await press("Save changes");
    expect(requests).toContainEqual({ address: PATCH, body: { model: "llama-scout" } });
    expect(screen.getByText("The changes to Groq, llama-scout are saved.")).toBeTruthy();
  });

  it("uses a new key to find the models and to save", async () => {
    await open();
    await press("Change");
    type("New key", KEY);
    await press("Find models");
    expect(requests.at(-1)).toEqual({
      address: "POST /api/v1/ai-models/available",
      body: { platform: "groq", key: KEY },
    });
    await press("Save changes");
    expect(requests).toContainEqual({ address: PATCH, body: { model: GROQ.model, key: KEY } });
  });

  it("asks nothing when nothing changed", async () => {
    await open();
    await press("Change");
    const before = requests.length;
    await press("Save changes");
    expect(requests).toHaveLength(before);
    expect(screen.queryByRole("form")).toBeNull();
  });
});

function problem(status: number, detail: string, errors?: { path: string; message: string }[]) {
  const code = status === 400 ? "invalid_request" : "service_unavailable";
  return Response.json(
    { type: "about:blank", title: "Problem", status, code, detail, request_id: "r", errors },
    { status },
  );
}

async function wait(milliseconds: number) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

async function open() {
  render(<AiModelsPage />);
  await wait(0);
}

async function openForm(platform: string) {
  await open();
  await press("Add AI");
  expect(document.activeElement).toBe(screen.getByLabelText("Platform"));
  choosePlatform(platform);
}

function choosePlatform(platform: string) {
  fireEvent.change(screen.getByLabelText("Platform"), { target: { value: platform } });
}

/** A button in the list also has the name of its AI, only for screen readers. */
async function press(name: string) {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}(: .*)?$`) }));
  await wait(0);
}

function row(name: string): HTMLElement {
  const item = screen.getByRole("heading", { name: new RegExp(`^${name}`) }).closest("li");
  if (!item) throw new Error(`There is no row for ${name}.`);
  return item;
}

/** The platforms in the order of the page. */
function names() {
  return screen
    .getAllByRole("listitem")
    .map((item) => within(item).getByRole("heading").firstElementChild?.textContent);
}

function isMainAction(name: string | RegExp) {
  return screen.getByRole("button", { name }).classList.contains("bg-signal");
}

function buttonsOf(name: string) {
  return within(row(name))
    .queryAllByRole("button")
    .map(({ textContent }) => textContent.replace(/: .*/, ""));
}

function field(label: string) {
  return screen.getByLabelText<HTMLInputElement>(label);
}

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

function models() {
  return screen
    .queryAllByRole<HTMLInputElement>("radio")
    .map(({ labels }) => labels?.[0]?.textContent);
}

function expectError(label: string, message: string) {
  const control = field(label);
  expect(control.getAttribute("aria-invalid")).toBe("true");
  const [error = ""] = (control.getAttribute("aria-describedby") ?? "").split(" ");
  expect(document.getElementById(error)?.textContent).toBe(message);
}
