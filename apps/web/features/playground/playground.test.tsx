import { type AiOption, MAX_IMAGE_BYTES } from "@vie/contracts";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STALLED_AFTER_MS } from "../../lib/upload-file";
import { Playground } from "./playground";
import { REPEAT_AFTER_MS } from "./use-ai-state";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const IMAGE_ID = "0199a000-0000-7000-8000-0000000000a1";
const ANALYSIS_ID = "0199a000-0000-7000-8000-0000000000b1";
const CREATED_AT = "2026-12-26T10:00:00.000Z";

let options: Record<"local" | "online", AiOption["unavailable_reason"]>;
/** Answers for each POST address, with a status when it is not 200. */
let answers: Record<string, () => Promise<Response>>;
let requests: { path: string; body: unknown }[];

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
    if (path === "/api/v1/ai-options") {
      requests.push({ path, body: null });
      return Promise.resolve(Response.json({ options: listOptions() }));
    }
    requests.push({ path, body: init.body ? JSON.parse(init.body as string) : null });
    return answers[path]?.() ?? Promise.reject(new Error(`Nothing answers ${path}`));
  });
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
  options = { local: null, online: null };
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
  };
  requests = [];
  FakeUpload.all = [];
  push.mockClear();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
    expectAnalyze("disabled");
  });
});

describe("the switch", () => {
  it("starts with the local AI, and remembers another choice", async () => {
    const { unmount } = await open();
    expectSwitch(true);
    expect(screen.getByText(/The photo is not sent to anyone\./)).toBeTruthy();

    fireEvent.click(screen.getByRole("switch"));
    expectSwitch(false);
    expect(screen.getByText("Sends the photo to Google Gemini.")).toBeTruthy();

    unmount();
    await open();
    expectSwitch(false);
  });

  it("keeps the local AI when the saved choice is unknown", async () => {
    localStorage.setItem("vie.ai", "something else");
    await open();
    expectSwitch(true);
  });

  it.each<[AiOption["unavailable_reason"], string]>([
    ["not_running", "The local AI is not running."],
    ["starting", "The local AI is starting."],
  ])("waits while the local AI is %s, and never moves by itself", async (reason, title) => {
    options.local = reason;
    await open();
    choose(file("room.jpg", "image/jpeg"));
    expect(screen.getByText(title)).toBeTruthy();
    expectAnalyze("disabled");
    expectSwitch(true);

    fireEvent.click(analyzeButton());
    await wait(REPEAT_AFTER_MS);
    expect(requests.map(({ path }) => path)).toEqual(["/api/v1/ai-options", "/api/v1/ai-options"]);

    options.local = null;
    await wait(REPEAT_AFTER_MS);
    expect(screen.queryByText(title)).toBeNull();
    expectAnalyze("enabled");
    expectSwitch(true);

    // It works now, so there is nothing left to ask.
    const asked = requests.length;
    await wait(REPEAT_AFTER_MS * 5);
    expect(requests).toHaveLength(asked);
  });

  it("says how to add the missing key", async () => {
    options.online = "no_key";
    await open();
    expect(screen.queryByText(/GEMINI_API_KEY/)).toBeNull();

    fireEvent.click(screen.getByRole("switch"));
    await wait(0);
    expect(screen.getByText(/Add GEMINI_API_KEY to \.env\.local and restart VIE\./)).toBeTruthy();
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
    expect(screen.getByRole("switch").getAttribute("aria-disabled")).toBe("true");

    await finishUpload(204);
    expect(sent()).toEqual([
      ["/api/v1/images", { file_name: "room.jpg", size_bytes: 10 }],
      [`/api/v1/images/${IMAGE_ID}/complete`, null],
      ["/api/v1/analyses", { image_ids: [IMAGE_ID], ai: "local" }],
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
    expect(requests.map(({ path }) => path)).toEqual(["/api/v1/images"]);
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
    profile: { id: IMAGE_ID, version: 1 },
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

function listOptions(): AiOption[] {
  return (["local", "online"] as const).map((ai) => ({
    ai,
    model: "A model",
    available: options[ai] === null,
    unavailable_reason: options[ai],
  }));
}

function json(body: unknown, status = 200) {
  return () => Promise.resolve(Response.json(body, { status }));
}

function problem(code: string, detail: string) {
  return json(
    { type: "about:blank", title: "Failed", status: 503, code, detail, request_id: "r" },
    503,
  );
}

function file(name: string, type: string, size = 10): File {
  return new File([new Uint8Array(size)], name, { type });
}

async function open() {
  const page = render(<Playground />);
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

/** What was sent to Core, without the questions about the AI. */
function sent() {
  return requests
    .filter(({ path }) => path !== "/api/v1/ai-options")
    .map(({ path, body }) => [path, body] as const);
}

function analyzeButton() {
  return screen.getByRole("button", { name: "Analyze" });
}

function expectAnalyze(state: "enabled" | "disabled") {
  expect(analyzeButton().getAttribute("aria-disabled")).toBe(String(state === "disabled"));
}

function expectSwitch(on: boolean) {
  expect(screen.getByRole("switch", { name: "Local AI" }).getAttribute("aria-checked")).toBe(
    String(on),
  );
}

function expectFailure(message: string | RegExp) {
  expect(screen.getByText(message).closest("[role=alert]")).not.toBeNull();
  expectAnalyze("enabled");
}
