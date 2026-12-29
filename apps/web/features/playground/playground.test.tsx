import {
  type AiModel,
  type AnalysisSummary,
  MAX_IMAGE_BYTES,
  type RecognitionProfile,
} from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STALLED_AFTER_MS } from "../../lib/upload-file";
import { ANNA, AsAdmin, AsUser, BEN } from "../accounts/fake-accounts";
import { CAREFUL, GROQ, LOCAL, notReady, savedAis } from "../ai-models/fake-ai-models";
import { REPEAT_AFTER_MS } from "../ai-models/use-ai-models";
import { Playground } from "./playground";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const IMAGE_ID = "0199a000-0000-7000-8000-0000000000a1";
const ANALYSIS_ID = "0199a000-0000-7000-8000-0000000000b1";
const CREATED_AT = "2026-12-26T10:00:00.000Z";

const RENOVATION: RecognitionProfile = {
  id: "0199a000-0000-7000-8000-0000000000d1",
  name: "Renovation",
  description: "Finds the parts of a room.",
  is_built_in: true,
  version: 1,
  task: { type: "detect", labels: [{ name: "wall", description: "" }], attributes: [] },
  updated_at: CREATED_AT,
};
const VEHICLE = ownTemplate(2, "Vehicle damage");
const SHELF = ownTemplate(3, "Shop shelf");

let ais: AiModel[];
let templates: () => Promise<Response>;
let templatesAsked: number;
/** Answers for each address that gets data, with a status when it is not 200. */
let answers: Record<string, () => Promise<Response>>;
let requests: { path: string; body: unknown }[];
/** The answer to the question for the photos that were already analyzed. */
let analyses: () => Promise<Response>;

/** The names of the two questions on the page. */
const AI = "AI for your photos";
const TEMPLATE = "What should VIE look for?";
/** Where the page remembers the last template. */
const KEY = `vie-template-${ANNA.id}`;

/** Stands in for the browser's own upload, so a test decides what happens to it. */
class FakeUpload {
  static all: FakeUpload[] = [];
  upload: { onprogress?: (event: object) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  status = 0;
  responseText = "";
  headers: Record<string, string> = {};
  aborted = false;
  address = "";
  sent: unknown;

  open(method: string, url: string) {
    this.address = `${method} ${url}`;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(file: unknown) {
    this.sent = file;
    FakeUpload.all.push(this);
  }
  abort() {
    this.aborted = true;
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }
  finish(status: number) {
    this.status = status;
    this.onload?.();
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("XMLHttpRequest", FakeUpload);
  vi.stubGlobal("fetch", (path: string, init: RequestInit) => {
    if (path === "/api/v1/ai-models") {
      requests.push({ path, body: null });
      return Promise.resolve(Response.json(savedAis(...ais)));
    }
    if (path === "/api/v1/recognition-profiles") {
      templatesAsked += 1;
      return templates();
    }
    if (path === "/api/v1/analyses" && init.method === "GET") return analyses();
    requests.push({ path, body: init.body ? JSON.parse(init.body as string) : null });
    return answers[path]?.() ?? Promise.reject(new Error(`Nothing answers ${path}`));
  });
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
  ais = [LOCAL, CAREFUL, GROQ];
  templates = savedTemplates(RENOVATION, VEHICLE, SHELF);
  templatesAsked = 0;
  answers = {
    "/api/v1/images": json({
      image: image("waiting_for_upload"),
      upload: {
        url: "/files/a.jpg?signature=s",
        method: "PUT",
        headers: { "x-test": "1" },
        expires_at: CREATED_AT,
      },
    }),
    [`/api/v1/images/${IMAGE_ID}/complete`]: json(image("processing")),
    "/api/v1/analyses": json(analysis()),
    "/api/v1/ai-models/active": json({ ...GROQ, is_active: true }),
  };
  analyses = json({ items: [], next_cursor: null });
  requests = [];
  FakeUpload.all = [];
  push.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  history.replaceState(null, "", "/");
  vi.useRealTimers();
});

describe("choosing a photo", () => {
  it.each([
    ["a PDF", file("notes.pdf", "application/pdf"), /notes\.pdf is not a JPEG, PNG, WebP or HEIC/],
    ["an empty file", file("a.jpg", "image/jpeg", 0), /a\.jpg is empty/],
    [
      "a file just over the limit",
      file("a.jpg", "image/jpeg", MAX_IMAGE_BYTES + 1),
      /a\.jpg is 20\.1 MB\. The limit is 20 MB/,
    ],
  ])("refuses %s at once, and keeps the photo that was there", async (_name, wrong, message) => {
    await open();
    choose(file("room.jpg", "image/jpeg"));
    choose(wrong);

    expect(screen.getByText(message).closest("[role=alert]")).not.toBeNull();
    expect(screen.getByText("room.jpg, 1 KB")).toBeTruthy();
  });

  it.each([
    ["exactly 20 MB", file("a.jpg", "image/jpeg", MAX_IMAGE_BYTES)],
    ["HEIC that the browser does not know", file("IMG_1.HEIC", "")],
  ])("accepts %s", async (_name, photo) => {
    await open();
    choose(photo);
    expect(screen.queryByText(/Choose another file|Choose a smaller photo/)).toBeNull();
    expectAnalyze("enabled");
  });

  it("explains why a HEIC photo has no preview, and still sends it", async () => {
    await open();
    choose(file("IMG_1.HEIC", "image/heic"));
    fireEvent.error(screen.getByRole("img"));

    expect(screen.getByText("The preview comes after the upload")).toBeTruthy();
    expect(screen.getByText("IMG_1.HEIC, 1 KB")).toBeTruthy();
    expectAnalyze("enabled");
  });

  it("asks for one photo when several are dropped", async () => {
    await open();
    choose(file("a.jpg", "image/jpeg"), file("b.jpg", "image/jpeg"));
    expect(screen.getByText("Choose one photo at a time.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Analyze" })).toBeNull();
  });
});

describe("the photos that were already analyzed", () => {
  it("shows the newest result as layers, with only a name for a screen reader", async () => {
    const deleted = summary({ image_id: crypto.randomUUID() });
    const newest = summary();
    analyses = json({
      items: [summary({ status: "failed", object_count: 0 }), deleted, newest],
      next_cursor: null,
    });
    answers[`/api/v1/analyses/${deleted.id}`] = json(completed(deleted, "wall"));
    answers[`/api/v1/analyses/${newest.id}`] = json(completed(newest, "wall_lamp", "wall_lamp"));
    answers[`/api/v1/images/${deleted.image_id}`] = problem("not_found", "No such photo.");
    answers[`/api/v1/images/${IMAGE_ID}`] = json(readyImage());
    const { container } = await open();
    await wait(0);

    const picture = container.querySelector(".stage");
    expect(screen.getByRole("group", { name: /^A photo, the objects in it/ })).toBe(picture);
    const layers = [...(picture?.querySelector(".stage-scene")?.children ?? [])];
    expect(layers.every((layer) => layer.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(picture?.textContent).toBe("Wall lamp2");
    expect(picture?.querySelector("img")?.getAttribute("src")).toBe("/files/display.jpg");
  });

  it("takes no example from an answer without objects, and still lists it", async () => {
    analyses = json({
      items: [summary({ task: "extract", profile_name: "Shop shelf", object_count: 0 })],
      next_cursor: null,
    });
    const { container } = await open();
    expect(container.querySelector(".stage")?.textContent).toBe("");
    const latest = within(screen.getByRole("region", { name: "Latest photos" }));
    expect(latest.getByRole("link", { name: /Answer ready.*Shop shelf$/ })).toBeTruthy();
  });

  it.each<[string, () => Promise<Response>]>([
    ["there is none", json({ items: [], next_cursor: null })],
    ["they do not load", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("shows plain layers and no list when %s", async (_name, answer) => {
    analyses = answer;
    const { container } = await open();
    expect(container.querySelectorAll(".stage-layer")).toHaveLength(3);
    expect(container.querySelector(".stage")?.textContent).toBe("");
    expect(screen.queryByRole("heading", { name: "Latest photos" })).toBeNull();
    expect(screen.queryAllByRole("alert").map(({ textContent }) => textContent)).toEqual([
      "",
      "",
      "",
    ]);
  });

  it("links to the newest four, and to all of them", async () => {
    const items = Array.from({ length: 5 }, () => summary({ status: "failed" }));
    analyses = json({ items, next_cursor: null });
    await open();
    const latest = within(screen.getByRole("region", { name: "Latest photos" }));
    expect(latest.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/analyses",
      ...items.slice(0, 4).map(({ id }) => `/analyses/${id}`),
    ]);
  });
});

describe("the choice of AI", () => {
  it("shows the active AI and where the photo goes, and saves another choice", async () => {
    await open();
    expectChosen("Local AI – Fast");
    expect(
      screen.getByRole("radio", {
        name: "Local AI – Fast LFM3-VL 2B Q4 Quicker. Runs on this computer. The photo is not sent to anyone.",
      }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("radio", { name: "Groq qwen/qwen3.8-27b Sends the photo to Groq." }),
    );
    expectChosen("Groq");
    await wait(0);
    expect(sent()).toEqual([["/api/v1/ai-models/active", { id: GROQ.id }]]);
  });

  it("says that the first photo waits, only for a local AI that must load first", async () => {
    const loading = () =>
      screen.queryByText(/^The first photo takes about 10 to 15 seconds longer/);
    await open();
    expect(loading()).toBeNull();

    fireEvent.click(
      screen.getByRole("radio", {
        name: "Local AI – Careful LFM3-VL 2B Q8 A little slower. Fewer mistakes about damage. Runs on this computer. The photo is not sent to anyone.",
      }),
    );
    expectChosen("Local AI – Careful");
    expect(loading()?.closest("[role=status]")).toBeTruthy();
    await wait(0);
    expect(sent()).toEqual([["/api/v1/ai-models/active", { id: CAREFUL.id }]]);

    fireEvent.click(radio("Groq"));
    expect(loading()).toBeNull();
  });

  it("says next to Analyze where the photo goes, and that something is wrong", async () => {
    ais = [LOCAL, notReady({ ...GROQ, has_key: false }, "no_key")];
    await open();
    choose(file("room.jpg", "image/jpeg"));
    expect(besideAnalyze()).toBe(
      "Template: RenovationRuns on this computer. The photo is not sent to anyone.",
    );

    fireEvent.click(radio("Groq"));
    expect(besideAnalyze()).toBe(
      "Template: RenovationSends the photo to Groq.VIE cannot analyze it yet. See why",
    );
    const target = screen.getByRole("link", { name: "See why" }).getAttribute("href") ?? "";
    expect(document.querySelector(target)?.textContent).toContain("Groq has no key.");
  });

  it("sends the photo to the AI on the screen, also when another tab changed the active one", async () => {
    await open();
    choose(file("room.jpg", "image/jpeg"));
    ais = [
      { ...LOCAL, is_active: false },
      { ...GROQ, is_active: true },
    ];
    fireEvent(document, new Event("visibilitychange"));
    await wait(0);
    expectChosen("Local AI – Fast");

    await press();
    await finishUpload(204);
    expect(sent().at(-1)?.[1]).toEqual({
      image_ids: [IMAGE_ID],
      ai_model_id: LOCAL.id,
      profile_id: RENOVATION.id,
    });
  });

  it("saves the last of several quick choices", async () => {
    await open();
    fireEvent.click(radio("Groq"));
    fireEvent.click(radio("Local AI – Fast"));
    fireEvent.click(radio("Groq"));
    fireEvent.click(radio("Local AI – Fast"));
    await wait(0);
    expect(sent().map(([, body]) => body)).toEqual([{ id: GROQ.id }, { id: LOCAL.id }]);
    expectChosen("Local AI – Fast");
  });

  it("keeps the choice for this photo when it cannot be saved", async () => {
    answers["/api/v1/ai-models/active"] = problem("service_unavailable", "Try again in a minute.");
    await open();
    choose(file("room.jpg", "image/jpeg"));
    fireEvent.click(radio("Groq"));
    await wait(0);
    expectFailure("VIE did not save this choice for the next photos. Try again in a minute.");
    expectChosen("Groq");
  });

  it("asks for another choice when the AI was deleted in another tab", async () => {
    answers["/api/v1/analyses"] = problem("invalid_request", "Some fields are not valid.", [
      { path: "ai_model_id", message: "There is no AI with this ID." },
    ]);
    ais = [
      { ...LOCAL, is_active: false },
      { ...GROQ, is_active: true },
    ];
    await open();
    choose(file("room.jpg", "image/jpeg"));
    ais = [LOCAL];
    await press();
    await finishUpload(204);
    expect(screen.getByText("This AI was deleted. Choose another one.")).toBeTruthy();
    expect(chosenIn(AI)).toEqual([]);
    expectAnalyze("disabled");

    // The photo is already there, so it is not sent again.
    answers["/api/v1/analyses"] = json(analysis());
    fireEvent.click(radio("Local AI – Fast"));
    await press();
    expect(FakeUpload.all).toHaveLength(1);
    expect(push).toHaveBeenCalledOnce();
  });

  it.each<[AiModel["unavailable_reason"], string]>([
    ["not_running", "The local AI is not running."],
    ["starting", "The local AI is starting."],
  ])("waits while the local AI is %s, and never moves by itself", async (reason, title) => {
    ais = [notReady(LOCAL, reason), GROQ];
    await open();
    choose(file("room.jpg", "image/jpeg"));
    expect(screen.getByText(title)).toBeTruthy();
    expectAnalyze("disabled");
    expectChosen("Local AI – Fast");

    fireEvent.click(analyzeButton());
    await wait(REPEAT_AFTER_MS);
    expect(requests.map(({ path }) => path)).toEqual(["/api/v1/ai-models", "/api/v1/ai-models"]);

    ais = [LOCAL, GROQ];
    await wait(REPEAT_AFTER_MS);
    expect(screen.queryByText(title)).toBeNull();
    expectAnalyze("enabled");
    expectChosen("Local AI – Fast");

    // It works now, so there is nothing left to ask.
    const asked = requests.length;
    await wait(REPEAT_AFTER_MS * 5);
    expect(requests).toHaveLength(asked);
  });

  it("sends no photo before there is an AI, and says where to add one", async () => {
    ais = [];
    await open();
    choose(file("room.jpg", "image/jpeg"));
    const text = screen.getByText("VIE has no AI yet. Add one, and it can look at your photos.");
    expect(text.closest("[role=status]")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Add AI" }).getAttribute("href")).toBe("/ai-models");
    expect(screen.queryByText(/was deleted/)).toBeNull();
    expect(screen.getByRole("link", { name: "See why" }).getAttribute("href")).toBe("#ai");
    expectAnalyze("disabled");
    fireEvent.click(analyzeButton());
    // Only a person can add one, so the page does not ask again by itself.
    await wait(REPEAT_AFTER_MS * 5);
    expect(requests).toHaveLength(1);

    ais = [{ ...GROQ, is_active: true }];
    fireEvent(document, new Event("visibilitychange"));
    await wait(0);
    expectChosen("Groq");
    expectAnalyze("enabled");
  });

  it("asks for a choice when no AI is in use", async () => {
    ais = [GROQ];
    await open();
    choose(file("room.jpg", "image/jpeg"));
    expect(screen.getByText("No AI is in use.")).toBeTruthy();
    expectAnalyze("disabled");
    fireEvent.click(radio("Groq"));
    expectAnalyze("enabled");
  });

  it("says where to add a missing key", async () => {
    ais = [LOCAL, notReady({ ...GROQ, has_key: false }, "no_key")];
    await open();
    expect(screen.queryByText("Groq has no key.")).toBeNull();

    fireEvent.click(radio("Groq"));
    expect(screen.getByText("Groq has no key.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add or change AI" }).getAttribute("href")).toBe(
      "/ai-models",
    );
  });
});

describe("for a user", () => {
  it("uses the chosen AI for the photo, and does not change it for everyone", async () => {
    await open(AsUser);
    expectChosen("Local AI – Fast");
    fireEvent.click(radio("Groq"));
    await wait(0);
    expectChosen("Groq");
    expect(sent()).toEqual([]);
    expect(screen.queryByText(/did not save/)).toBeNull();

    choose(file("room.jpg", "image/jpeg"));
    await press();
    await finishUpload(204);
    expect(sent().at(-1)?.[1]).toHaveProperty("ai_model_id", GROQ.id);
  });

  it("sends them to an admin for what they cannot change", async () => {
    ais = [LOCAL, notReady({ ...GROQ, has_key: false }, "no_key")];
    await open(AsUser);
    expect(screen.queryByRole("link", { name: "Add or change AI" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Make or change templates" })).toBeNull();
    expect(screen.getByRole("link", { name: "See all templates" })).toBeTruthy();
    fireEvent.click(radio("Groq"));
    expect(screen.getByText(/Ask an admin to add one, or choose another AI/)).toBeTruthy();
    cleanup();

    ais = [];
    await open(AsUser);
    expect(screen.getByText("VIE has no AI yet. Ask an admin to add one.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Add AI" })).toBeNull();
  });

  it("does not start with the template of the last person", async () => {
    await open();
    fireEvent.click(radio("Shop shelf"));
    cleanup();
    await open(AsUser);
    expectChosen("Renovation", TEMPLATE);
    fireEvent.click(radio("Vehicle damage"));
    expect(localStorage.getItem(`vie-template-${BEN.id}`)).toBe(VEHICLE.id);
    cleanup();
    await open();
    expectChosen("Shop shelf", TEMPLATE);
  });
});

describe("the choice of template", () => {
  it("starts with the one that comes with VIE, and sends the chosen one", async () => {
    await open();
    expectChosen("Renovation", TEMPLATE);
    const question = within(screen.getByRole("group", { name: TEMPLATE }));
    expect(question.getAllByRole("radio")[0]).toBe(
      question.getByRole("radio", { name: "Renovation Finds the parts of a room." }),
    );
    expect(
      screen.getByRole("link", { name: "Make or change templates" }).getAttribute("href"),
    ).toBe("/templates");

    fireEvent.click(radio("Vehicle damage"));
    expectChosen("Vehicle damage", TEMPLATE);
    choose(file("room.jpg", "image/jpeg"));
    expect(besideAnalyze()).toMatch(/^Template: Vehicle damage/);
    await press();
    await finishUpload(204);
    expect(sent().at(-1)?.[1]).toHaveProperty("profile_id", VEHICLE.id);
  });

  it("takes the one in the address first, until the person chooses another", async () => {
    localStorage.setItem(KEY, SHELF.id);
    history.replaceState(null, "", `/?template=${VEHICLE.id}&other=1#ai`);
    const { unmount } = await open();
    expectChosen("Vehicle damage", TEMPLATE);
    expect(location.search).toBe(`?template=${VEHICLE.id}&other=1`);
    // It is also the first one for the next photo.
    expect(localStorage.getItem(KEY)).toBe(VEHICLE.id);

    fireEvent.click(radio("Shop shelf"));
    expectChosen("Shop shelf", TEMPLATE);
    expect(location.search + location.hash).toBe("?other=1#ai");

    unmount();
    await open();
    expectChosen("Shop shelf", TEMPLATE);
  });

  it("says when the one in the address does not exist, until the person chooses", async () => {
    localStorage.setItem(KEY, SHELF.id);
    history.replaceState(null, "", "/?template=gone");
    await open();
    const notice = "The template in this link does not exist. VIE chose Shop shelf.";
    expect(screen.getByText(notice).closest("[role=status]")).not.toBeNull();
    expectChosen("Shop shelf", TEMPLATE);
    expect(localStorage.getItem(KEY)).toBe(SHELF.id);

    fireEvent.click(radio("Renovation"));
    expect(screen.queryByText(/The template in this link/)).toBeNull();
    expect(location.search).toBe("");
  });

  it("silently goes back to the first one when the remembered one was deleted", async () => {
    localStorage.setItem(KEY, "0199a000-0000-7000-8000-0000000000d9");
    await open();
    expectChosen("Renovation", TEMPLATE);
    expect(screen.queryByText(/deleted|does not exist/)).toBeNull();
  });

  it("works when the browser blocks its storage", async () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    await open();
    expectChosen("Renovation", TEMPLATE);
    fireEvent.click(radio("Shop shelf"));
    expectChosen("Shop shelf", TEMPLATE);
  });

  it("asks for another choice when it was deleted in another tab, and keeps the photo", async () => {
    answers["/api/v1/analyses"] = problem("invalid_request", "Some fields are not valid.", [
      { path: "profile_id", message: "There is no recognition profile with this ID." },
    ]);
    await open();
    fireEvent.click(radio("Vehicle damage"));
    choose(file("room.jpg", "image/jpeg"));
    await press();
    templates = savedTemplates(RENOVATION, SHELF);
    requests = [];
    templatesAsked = 0;
    await finishUpload(204);

    expect(templatesAsked).toBe(1);
    expect(requests.map(({ path }) => path)).toContain("/api/v1/ai-models");
    expect(screen.getByText("This template was deleted. Choose another one.")).toBeTruthy();
    expect(chosenIn(TEMPLATE)).toEqual([]);
    expectAnalyze("disabled");
    expect(screen.getByRole("link", { name: "See why" }).getAttribute("href")).toBe("#template");

    answers["/api/v1/analyses"] = json(analysis());
    fireEvent.click(radio("Renovation"));
    await press();
    expect(FakeUpload.all).toHaveLength(1);
    expect(sent().at(-1)?.[1]).toHaveProperty("profile_id", RENOVATION.id);
    expect(push).toHaveBeenCalledOnce();
  });

  it("does not analyze before the templates are there, and keeps asking for them", async () => {
    templates = problem("service_unavailable", "Try again in a minute.");
    await open();
    choose(file("room.jpg", "image/jpeg"));
    expect(screen.getByText("The templates did not load.")).toBeTruthy();
    expectAnalyze("disabled");

    templates = savedTemplates(RENOVATION);
    await wait(REPEAT_AFTER_MS);
    expect(screen.queryByText("The templates did not load.")).toBeNull();
    expectAnalyze("enabled");

    // A later question without an answer changes nothing for the template on the screen.
    templates = problem("service_unavailable", "Try again in a minute.");
    fireEvent(document, new Event("visibilitychange"));
    await wait(0);
    expectAnalyze("enabled");
  });

  it("shows six, and all of them on request", async () => {
    const more = Array.from({ length: 6 }, (_, index) => ownTemplate(index + 2, `Own ${index}`));
    templates = savedTemplates(RENOVATION, ...more);
    localStorage.setItem(KEY, more[5]?.id ?? "");
    await open();
    const names = () =>
      within(screen.getByRole("group", { name: TEMPLATE }))
        .getAllByRole("radio")
        .map((one) => one.closest("label")?.querySelector(".font-semibold")?.textContent);
    // The chosen one is the last, and still there.
    expect(names()).toHaveLength(7);
    fireEvent.click(radio("Renovation"));
    expect(names()).toEqual(["Renovation", "Own 0", "Own 1", "Own 2", "Own 3", "Own 4"]);

    fireEvent.click(screen.getByRole("button", { name: "Show all 7 templates" }));
    expect(names()).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(names()).toHaveLength(6);
  });

  it("gives advice only for an own template with the small local AI", async () => {
    await open();
    const advice = () => screen.queryByText(/^The local AI is small\./);
    expect(advice()).toBeNull();
    fireEvent.click(radio("Vehicle damage"));
    expect(advice()).not.toBeNull();
    fireEvent.click(radio("Groq"));
    expect(advice()).toBeNull();
  });
});

describe("sending the photo", () => {
  it("uploads with progress, then opens the result", async () => {
    const photo = file("room.jpg", "image/jpeg");
    await open();
    choose(photo);
    await press();

    const [upload] = FakeUpload.all;
    expect(upload?.address).toBe("PUT /files/a.jpg?signature=s");
    expect(upload?.headers).toEqual({ "x-test": "1" });
    expect(upload?.sent).toBe(photo);
    act(() => upload?.progress(45, 100));
    expect(screen.getByRole("progressbar").getAttribute("value")).toBe("45");
    expect(screen.getByText("Uploading the photo").getAttribute("role")).toBe("status");
    for (const name of [AI, TEMPLATE]) {
      expect(screen.getByRole("group", { name })).toHaveProperty("disabled", true);
    }

    await finishUpload(204);
    expect(sent()).toEqual([
      ["/api/v1/images", { file_name: "room.jpg", size_bytes: 10 }],
      [`/api/v1/images/${IMAGE_ID}/complete`, null],
      [
        "/api/v1/analyses",
        { image_ids: [IMAGE_ID], ai_model_id: LOCAL.id, profile_id: RENOVATION.id },
      ],
    ]);
    expect(push).toHaveBeenCalledExactlyOnceWith(`/analyses/${ANALYSIS_ID}`);
  });

  it("does nothing on a second press, even while the result page opens", async () => {
    await open();
    choose(file("room.jpg", "image/jpeg"));
    fireEvent.click(analyzeButton());
    await press();
    expect(FakeUpload.all).toHaveLength(1);

    await finishUpload(204);
    await press();
    expect(sent()).toHaveLength(3);
    expect(push).toHaveBeenCalledOnce();
  });

  it("does not upload again after a later step failed", async () => {
    const works = answers["/api/v1/analyses"];
    answers["/api/v1/analyses"] = problem("service_unavailable", "The AI is not running.");
    await open();
    choose(file("room.jpg", "image/jpeg"));
    await press();
    await finishUpload(204);
    expectFailure("The AI is not running.");
    expect(push).not.toHaveBeenCalled();

    if (works) answers["/api/v1/analyses"] = works;
    requests = [];
    await press();
    expect(screen.queryByText("The AI is not running.")).toBeNull();
    expect(sent().map(([path]) => path)).toEqual(["/api/v1/analyses"]);
    expect(FakeUpload.all).toHaveLength(1);
    expect(push).toHaveBeenCalledOnce();
  });

  it("uploads again when VIE does not accept the upload", async () => {
    answers[`/api/v1/images/${IMAGE_ID}/complete`] = problem("conflict", "The file is missing.");
    await open();
    choose(file("room.jpg", "image/jpeg"));
    await press();
    await finishUpload(204);
    expectFailure("The file is missing.");

    await press();
    expect(FakeUpload.all).toHaveLength(2);
  });

  it("uploads another photo after a failure", async () => {
    answers["/api/v1/analyses"] = problem("service_unavailable", "The AI is not running.");
    await open();
    choose(file("room.jpg", "image/jpeg"));
    await press();
    await finishUpload(204);

    choose(file("kitchen.jpg", "image/jpeg"));
    expect(screen.queryByText("The AI is not running.")).toBeNull();
    await press();
    expect(FakeUpload.all).toHaveLength(2);
    expect((FakeUpload.all[1]?.sent as File).name).toBe("kitchen.jpg");
  });

  it.each<[string, () => void | Promise<void>, string]>([
    ["is refused", () => finishUpload(500), "VIE cannot be reached."],
    ["loses the connection", () => FakeUpload.all[0]?.onerror?.(), "VIE cannot be reached."],
    ["stands still", () => wait(STALLED_AFTER_MS), "The upload stopped."],
  ])("lets the person try again when the upload %s", async (_name, breakUpload, message) => {
    await open();
    choose(file("room.jpg", "image/jpeg"));
    await press();
    await act(async () => {
      await breakUpload();
    });
    await wait(0);

    expectFailure(new RegExp(`^${message}`));
    expect(screen.getByText("room.jpg, 1 KB")).toBeTruthy();
    await press();
    expect(FakeUpload.all).toHaveLength(2);
  });

  it("says to press again when the upload link has expired, and then gets a new one", async () => {
    await open();
    choose(file("room.jpg", "image/jpeg"));
    await press();
    await finishUpload(
      401,
      JSON.stringify({
        type: "about:blank",
        title: "Unauthorized",
        status: 401,
        code: "unauthorized",
        detail: "This link is not valid or has expired.",
        request_id: "req-1",
      }),
    );
    expect(screen.getByText("The upload waited too long. Press Analyze again.")).toBeTruthy();

    requests = [];
    await press();
    expect(sent().map(([path]) => path)).toEqual(["/api/v1/images"]);
  });

  it("does not stop a slow upload that still moves", async () => {
    await open();
    choose(file("room.jpg", "image/jpeg"));
    await press();
    for (let percent = 10; percent <= 90; percent += 10) {
      await wait(STALLED_AFTER_MS - 1_000);
      act(() => FakeUpload.all[0]?.progress(percent, 100));
    }
    expect(FakeUpload.all[0]?.aborted).toBe(false);
    expect(screen.getByRole("progressbar").getAttribute("value")).toBe("90");
  });

  it("refuses an answer that is not in the agreed format", async () => {
    answers["/api/v1/images"] = json({ id: "1" });
    await open();
    choose(file("room.jpg", "image/jpeg"));
    await press();
    expectFailure("VIE gave an answer that this page cannot read.");
    expect(FakeUpload.all).toHaveLength(0);
  });

  it("stops the upload when the person leaves the page", async () => {
    const { unmount } = await open();
    choose(file("room.jpg", "image/jpeg"));
    await press();
    unmount();
    await wait(0);
    expect(FakeUpload.all[0]?.aborted).toBe(true);
    expect(push).not.toHaveBeenCalled();
  });
});

function image(status: string) {
  return {
    id: IMAGE_ID,
    status,
    file_name: "room.jpg",
    width: null,
    height: null,
    rejected_reason: null,
    display_url: null,
    thumbnail_url: null,
    created_at: CREATED_AT,
  };
}

function analysis() {
  return {
    contract_version: "1.0",
    id: ANALYSIS_ID,
    status: "queued",
    ai: "local",
    ai_name: "Local AI – Fast",
    profile: { id: RENOVATION.id, name: "Renovation", version: 1 },
    images: [],
    data: null,
    executions: [],
    validation: { schema_valid: true, rule_violations: [] },
    review: { status: "not_required", reasons: [] },
    error: null,
    created_at: CREATED_AT,
    started_at: null,
    finished_at: null,
  };
}

function summary(changes: Partial<AnalysisSummary> = {}): AnalysisSummary {
  return {
    id: crypto.randomUUID(),
    status: "completed",
    ai: "local",
    ai_name: "Local AI – Fast",
    created_at: CREATED_AT,
    finished_at: CREATED_AT,
    error: null,
    image_id: IMAGE_ID,
    object_count: 2,
    profile_name: "Renovation",
    task: "detect",
    ...changes,
  };
}

function completed({ id, image_id }: AnalysisSummary, ...labels: string[]) {
  const objects = labels.map((label) => ({
    id: crypto.randomUUID(),
    label,
    attributes: {},
    box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
    outline: null,
    confidence: null,
    execution_id: IMAGE_ID,
  }));
  return {
    ...analysis(),
    id,
    status: "completed",
    images: [{ id: image_id, classifications: [], objects, texts: [] }],
  };
}

function readyImage() {
  return {
    ...image("ready"),
    width: 1200,
    height: 800,
    display_url: "/files/display.jpg",
    thumbnail_url: "/files/thumbnail.jpg",
  };
}

function ownTemplate(number: number, name: string): RecognitionProfile {
  return {
    id: `0199a000-0000-7000-8000-0000000000d${number}`,
    name,
    description: `About ${name.toLowerCase()}.`,
    is_built_in: false,
    version: 1,
    task: {
      type: "extract",
      instructions: "Describe it.",
      answer: {
        kind: "group",
        hint: "",
        fields: [{ name: "a", shape: { kind: "text", hint: "" } }],
      },
    },
    updated_at: CREATED_AT,
  };
}

function savedTemplates(...items: RecognitionProfile[]) {
  return json({ items, ready_made: [] });
}

function json(body: unknown, status = 200) {
  return () => Promise.resolve(Response.json(body, { status }));
}

function problem(code: string, detail: string, errors?: { path: string; message: string }[]) {
  return json(
    { type: "about:blank", title: "Failed", status: 503, code, detail, request_id: "r", errors },
    503,
  );
}

function file(name: string, type: string, size = 10): File {
  return new File([new Uint8Array(size)], name, { type });
}

async function open(wrapper = AsAdmin) {
  const page = render(<Playground />, { wrapper });
  await wait(0);
  return page;
}

async function wait(milliseconds: number) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

function choose(...files: File[]) {
  fireEvent.change(screen.getByLabelText(/^(Choose|Change) photo$/), { target: { files } });
}

async function press() {
  fireEvent.click(analyzeButton());
  await wait(0);
}

async function finishUpload(status: number, answer = "") {
  const upload = FakeUpload.all.at(-1);
  if (upload) upload.responseText = answer;
  act(() => upload?.finish(status));
  await wait(0);
}

/** What was sent to Core, without the questions about the saved AIs. */
function sent() {
  return requests
    .filter(({ path }) => path !== "/api/v1/ai-models")
    .map(({ path, body }) => [path, body] as const);
}

function analyzeButton() {
  return screen.getByRole("button", { name: "Analyze" });
}

function expectAnalyze(state: "enabled" | "disabled") {
  expect(analyzeButton().getAttribute("aria-disabled")).toBe(state === "disabled" ? "true" : null);
}

/** The words that a screen reader reads with the button. */
function besideAnalyze() {
  const id = analyzeButton().getAttribute("aria-describedby") ?? "";
  return document.getElementById(id)?.textContent;
}

function radio(name: string) {
  return screen.getByRole("radio", { name: new RegExp(`^${name}`) });
}

function chosenIn(group: string) {
  return within(screen.getByRole("group", { name: group })).queryAllByRole("radio", {
    checked: true,
  });
}

function expectChosen(name: string, group = AI) {
  expect(chosenIn(group)).toEqual([radio(name)]);
}

function expectFailure(message: string | RegExp) {
  expect(screen.getByText(message).closest("[role=alert]")).not.toBeNull();
  expectAnalyze("enabled");
}
